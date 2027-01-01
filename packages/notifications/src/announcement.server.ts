import {
	type AnnouncementStatus as AnnouncementStatusValue,
	announcementStatusAfterDispatch,
	normalizeAnnouncementChannels,
} from "@dam/contracts/notifications/announcement";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import type { OutboxEvent } from "@dam/server-kit/generated/prisma/client";
import {
	AnnouncementRecipientStatus,
	AnnouncementStatus,
	OutboxStatus,
} from "@dam/server-kit/generated/prisma/client";
import { OutboxPermanentError } from "@dam/server-kit/outbox/errors.server";
import { z } from "zod";
import { sendAnnouncementEmail } from "./email.server";

export const ANNOUNCEMENT_EMAIL_OUTBOX = "announcement.email";

/** `announcement.email` outbox 事件负载：由应用层在派发时生成并快照正文渲染结果 */
export interface AnnouncementEmailEventPayload {
	announcementId: string;
	recipientId: string;
	to: string;
	subject: string;
	kind: string;
	title: string;
	summary: string;
	aiSummary: string | null;
	bodyText: string;
	bodyHtml: string;
	link: string | null;
}

const payloadSchema = z.object({
	announcementId: z.string().min(1),
	recipientId: z.string().min(1),
	to: z.string().min(1),
	subject: z.string().min(1),
	kind: z.string().default("announcement"),
	title: z.string().min(1),
	summary: z.string().default(""),
	aiSummary: z.string().nullable().optional(),
	bodyText: z.string().default(""),
	bodyHtml: z.string().default(""),
	link: z.string().nullable().optional(),
});

const STATUS_ENUM: Record<AnnouncementStatusValue, AnnouncementStatus> = {
	draft: AnnouncementStatus.DRAFT,
	scheduled: AnnouncementStatus.SCHEDULED,
	sending: AnnouncementStatus.SENDING,
	sent: AnnouncementStatus.SENT,
	failed: AnnouncementStatus.FAILED,
	cancelled: AnnouncementStatus.CANCELLED,
};

function jsonChannelList(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value.filter((item): item is string => typeof item === "string");
}

function mergeChannel(value: unknown, channel: string): string[] {
	return normalizeAnnouncementChannels([...jsonChannelList(value), channel]);
}

async function handleAnnouncementEmailEvent(event: OutboxEvent): Promise<void> {
	const parsed = payloadSchema.safeParse(event.payload);
	if (!parsed.success) {
		throw new OutboxPermanentError("invalid announcement.email outbox payload");
	}
	const payload = parsed.data;
	const prisma = getPrisma();
	const recipient = await prisma.announcementRecipient.findUnique({
		where: { id: payload.recipientId },
	});
	if (!recipient) return;
	// 已成功投递（站内 + 邮件）的收件人直接跳过，保证重试幂等
	if (recipient.status === AnnouncementRecipientStatus.SENT) return;

	const result = await sendAnnouncementEmail({
		to: payload.to,
		subject: payload.subject,
		kind: payload.kind,
		title: payload.title,
		summary: payload.summary,
		aiSummary: payload.aiSummary ?? null,
		bodyText: payload.bodyText,
		bodyHtml: payload.bodyHtml,
		link: payload.link ?? null,
		idempotencyKey: `announcement/${payload.announcementId}/${payload.recipientId}`,
	});

	if (result.status === "sent") {
		await prisma.announcementRecipient.update({
			where: { id: recipient.id },
			data: {
				status: AnnouncementRecipientStatus.SENT,
				channelsSent: mergeChannel(recipient.channelsSent, "email"),
				sentAt: new Date(),
				error: null,
			},
		});
		await refreshAnnouncementDispatchState(payload.announcementId);
		return;
	}

	if (result.status === "failed") {
		await prisma.announcementRecipient
			.update({
				where: { id: recipient.id },
				data: {
					status: AnnouncementRecipientStatus.FAILED,
					error: result.error.slice(0, 500),
				},
			})
			.catch(() => {});
		await refreshAnnouncementDispatchState(payload.announcementId).catch(
			() => {},
		);
		if (result.retryable === false) {
			throw new OutboxPermanentError(result.error);
		}
		throw new Error(result.error);
	}

	// skipped：邮件未配置或收件人不可用；若站内通知已写入仍视为已送达
	const channelsSent = jsonChannelList(recipient.channelsSent);
	const deliveredInApp =
		Boolean(recipient.notificationId) || channelsSent.length > 0;
	await prisma.announcementRecipient
		.update({
			where: { id: recipient.id },
			data: {
				status: deliveredInApp
					? AnnouncementRecipientStatus.SENT
					: AnnouncementRecipientStatus.SKIPPED,
				channelsSent,
				error: `skipped: ${result.reason}`.slice(0, 500),
				sentAt: deliveredInApp
					? (recipient.sentAt ?? new Date())
					: recipient.sentAt,
			},
		})
		.catch(() => {});
	await refreshAnnouncementDispatchState(payload.announcementId).catch(
		() => {},
	);
}

export interface AnnouncementDispatchCountsResult {
	sent: number;
	skipped: number;
	failed: number;
	pending: number;
	status: AnnouncementStatus;
}

/** 根据收件人投递明细重新汇总公告发送计数与状态 */
export async function refreshAnnouncementDispatchState(
	announcementId: string,
): Promise<AnnouncementDispatchCountsResult> {
	const prisma = getPrisma();
	const [sent, skipped, failed, pending] = await Promise.all([
		prisma.announcementRecipient.count({
			where: { announcementId, status: AnnouncementRecipientStatus.SENT },
		}),
		prisma.announcementRecipient.count({
			where: { announcementId, status: AnnouncementRecipientStatus.SKIPPED },
		}),
		prisma.announcementRecipient.count({
			where: { announcementId, status: AnnouncementRecipientStatus.FAILED },
		}),
		prisma.announcementRecipient.count({
			where: { announcementId, status: AnnouncementRecipientStatus.PENDING },
		}),
	]);
	const statusValue = announcementStatusAfterDispatch({
		sent,
		skipped,
		failed,
		pending,
	});
	await prisma.announcement.update({
		where: { id: announcementId },
		data: {
			status: STATUS_ENUM[statusValue],
			sentCount: sent,
			skippedCount: skipped,
			failedCount: failed,
			...(statusValue === "sent" ? { sentAt: new Date() } : {}),
		},
	});
	return {
		sent,
		skipped,
		failed,
		pending,
		status: STATUS_ENUM[statusValue],
	};
}

export { handleAnnouncementEmailEvent };

const DEFAULT_ANNOUNCEMENT_STALE_MS = 15 * 60_000;

export interface ReconcileStaleAnnouncementsOptions {
	now?: Date;
	staleMs?: number;
	limit?: number;
}

export interface ReconcileStaleAnnouncementsResult {
	reconciled: number;
	failedRecipients: number;
}

/**
 * 处理长时间停留在 SENDING 的公告：
 * - 若公告仍有活跃的 PENDING / PROCESSING邮件事件，交给正常批次处理；
 * - 否则把遗留 PENDING 收件人标记为 FAILED（sending interrupted），并刷新公告状态；
 * - 没有任何收件人的中断公告直接标记 FAILED，避免被汇总为 sent。
 */
export async function reconcileStaleAnnouncements(
	options: ReconcileStaleAnnouncementsOptions = {},
): Promise<ReconcileStaleAnnouncementsResult> {
	const prisma = getPrisma();
	const now = options.now ?? new Date();
	const staleMs = Math.max(options.staleMs ?? DEFAULT_ANNOUNCEMENT_STALE_MS, 1);
	const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
	const staleBefore = new Date(now.getTime() - staleMs);
	const stuck = await prisma.announcement.findMany({
		where: {
			status: AnnouncementStatus.SENDING,
			updatedAt: { lte: staleBefore },
		},
		orderBy: { updatedAt: "asc" },
		take: limit,
	});
	let reconciled = 0;
	let failedRecipients = 0;
	for (const announcement of stuck) {
		const activeEvents = await prisma.outboxEvent.count({
			where: {
				type: ANNOUNCEMENT_EMAIL_OUTBOX,
				aggregateId: announcement.id,
				status: { in: [OutboxStatus.PENDING, OutboxStatus.PROCESSING] },
			},
		});
		if (activeEvents > 0) continue;

		const pending = await prisma.announcementRecipient.updateMany({
			where: {
				announcementId: announcement.id,
				status: AnnouncementRecipientStatus.PENDING,
			},
			data: {
				status: AnnouncementRecipientStatus.FAILED,
				error: "sending interrupted",
			},
		});
		failedRecipients += pending.count;

		const totalRecipients = await prisma.announcementRecipient.count({
			where: { announcementId: announcement.id },
		});
		if (totalRecipients === 0) {
			await prisma.announcement.update({
				where: { id: announcement.id },
				data: { status: AnnouncementStatus.FAILED },
			});
		} else {
			await refreshAnnouncementDispatchState(announcement.id);
		}
		reconciled += 1;
	}
	return { reconciled, failedRecipients };
}

function payloadRecipientId(value: unknown): string | null {
	if (typeof value !== "object" || value === null) return null;
	const candidate = (value as { recipientId?: unknown }).recipientId;
	return typeof candidate === "string" && candidate ? candidate : null;
}

/**
 * 人工重试公告的失败收件人：
 * 找到每个未送达收件人最近一条 FAILED 的 announcement.email 事件并重置为 PENDING，
 * 同时把收件人恢复为 PENDING，随后由 worker / cron 按正常批次重试。
 */
export async function retryFailedAnnouncementEmails(
	announcementId: string,
	now = new Date(),
): Promise<number> {
	const prisma = getPrisma();
	const events = await prisma.outboxEvent.findMany({
		where: {
			type: ANNOUNCEMENT_EMAIL_OUTBOX,
			aggregateId: announcementId,
			status: OutboxStatus.FAILED,
		},
		orderBy: { updatedAt: "desc" },
	});
	if (events.length === 0) return 0;

	const latestEventByRecipient = new Map<string, OutboxEvent>();
	for (const event of events) {
		const recipientId = payloadRecipientId(event.payload);
		if (!recipientId || latestEventByRecipient.has(recipientId)) continue;
		latestEventByRecipient.set(recipientId, event);
	}
	if (latestEventByRecipient.size === 0) return 0;

	const recipients = await prisma.announcementRecipient.findMany({
		where: {
			announcementId,
			id: { in: Array.from(latestEventByRecipient.keys()) },
		},
		select: { id: true, status: true },
	});
	const requeueEventIds: string[] = [];
	const resetRecipientIds: string[] = [];
	for (const recipient of recipients) {
		if (
			recipient.status === AnnouncementRecipientStatus.SENT ||
			recipient.status === AnnouncementRecipientStatus.SKIPPED
		) {
			continue;
		}
		const event = latestEventByRecipient.get(recipient.id);
		if (!event) continue;
		requeueEventIds.push(event.id);
		resetRecipientIds.push(recipient.id);
	}
	if (requeueEventIds.length === 0) return 0;

	await prisma.outboxEvent.updateMany({
		where: {
			id: { in: requeueEventIds },
			status: OutboxStatus.FAILED,
		},
		data: {
			status: OutboxStatus.PENDING,
			attempts: 0,
			recoveryAttempts: 0,
			permanentFailure: false,
			availableAt: now,
			lockedAt: null,
		},
	});
	await prisma.announcementRecipient.updateMany({
		where: { id: { in: resetRecipientIds } },
		data: { status: AnnouncementRecipientStatus.PENDING, error: null },
	});
	await refreshAnnouncementDispatchState(announcementId);
	return requeueEventIds.length;
}
