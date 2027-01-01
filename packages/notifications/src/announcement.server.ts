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
} from "@dam/server-kit/generated/prisma/client";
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
		throw new Error("invalid announcement.email outbox payload");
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
