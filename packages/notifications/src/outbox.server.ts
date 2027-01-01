import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	type OutboxEvent,
	OutboxStatus,
} from "@dam/server-kit/generated/prisma/client";
import { OutboxPermanentError } from "@dam/server-kit/outbox/errors.server";
import {
	type ProcessOutboxBatchResult,
	processOutboxBatch,
} from "@dam/server-kit/outbox/outbox.server";
import { z } from "zod";
import {
	ANNOUNCEMENT_EMAIL_OUTBOX,
	handleAnnouncementEmailEvent,
	reconcileStaleAnnouncements,
} from "./announcement.server";
import { sendNotificationEmail } from "./email.server";

export const NOTIFICATION_EMAIL_OUTBOX = "notification.email";
export { ANNOUNCEMENT_EMAIL_OUTBOX } from "./announcement.server";

const payloadSchema = z.object({
	notificationId: z.string().min(1),
	recipientEmail: z.string().nullable().optional(),
});

async function handleNotificationEmailEvent(event: OutboxEvent): Promise<void> {
	const parsed = payloadSchema.safeParse(event.payload);
	if (!parsed.success) {
		throw new OutboxPermanentError("invalid notification.email outbox payload");
	}
	const prisma = getPrisma();
	const notification = await prisma.notification.findUnique({
		where: { id: parsed.data.notificationId },
		include: { recipient: { select: { email: true } } },
	});
	if (!notification) return;

	const to = parsed.data.recipientEmail || notification.recipient.email || null;
	if (!to) {
		await prisma.notification.update({
			where: { id: notification.id },
			data: { emailError: "skipped: no_recipient" },
		});
		return;
	}

	const result = await sendNotificationEmail({
		to,
		subject: notification.title,
		title: notification.title,
		body: notification.body,
		link: notification.link,
		type: String(notification.type),
		idempotencyKey: `notification/${notification.id}`,
	});

	if (result.status === "sent") {
		await prisma.notification.update({
			where: { id: notification.id },
			data: { emailSentAt: new Date(), emailError: null },
		});
		return;
	}
	if (result.status === "failed") {
		await prisma.notification
			.update({
				where: { id: notification.id },
				data: { emailError: result.error.slice(0, 500) },
			})
			.catch(() => {});
		if (result.retryable === false) {
			throw new OutboxPermanentError(result.error);
		}
		throw new Error(result.error);
	}
	await prisma.notification
		.update({
			where: { id: notification.id },
			data: { emailError: `skipped: ${result.reason}`.slice(0, 500) },
		})
		.catch(() => {});
}

const DEFAULT_RECOVERY_COOLDOWN_MS = 10 * 60_000;
const DEFAULT_MAX_RECOVERY_ATTEMPTS = 3;
const DEFAULT_RECOVERY_MAX_AGE_MS = 24 * 60 * 60_000;
const DEFAULT_ANNOUNCEMENT_STALE_MS = 15 * 60_000;

function positiveIntEnv(name: string, fallback: number): number {
	const value = Number(process.env[name]);
	return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback;
}

export interface EmailOutboxMaintenanceOptions {
	now?: Date;
	cooldownMs?: number;
	maxRecoveryAttempts?: number;
	maxAgeMs?: number;
	staleSendingMs?: number;
	limit?: number;
}

export interface ProcessNotificationEmailOutboxOptions {
	limit?: number;
	/** 是否执行失败补发与卡死公告对账；worker / cron 默认执行，即时触发可关闭 */
	maintenance?: boolean;
	maintenanceOptions?: EmailOutboxMaintenanceOptions;
}

export interface ProcessNotificationEmailOutboxResult
	extends ProcessOutboxBatchResult {
	recovered: number;
	reconciled: number;
}

/**
 * 将冷却期后仍处于 FAILED 的邮件事件重新入队：
 * - 仅处理 notification.email / announcement.email；
 * - 排除永久失败、超过最大恢复轮数或超过最长重试窗口的事件；
 * - 重置 attempts 并累加 recoveryAttempts，使用原 event payload 幂等重试。
 */
export async function recoverFailedEmailOutboxEvents(
	options: EmailOutboxMaintenanceOptions = {},
): Promise<number> {
	const prisma = getPrisma();
	const now = options.now ?? new Date();
	const cooldownMs =
		options.cooldownMs ??
		positiveIntEnv("OUTBOX_RETRY_COOLDOWN_MS", DEFAULT_RECOVERY_COOLDOWN_MS);
	const maxRecoveryAttempts =
		options.maxRecoveryAttempts ??
		positiveIntEnv(
			"OUTBOX_MAX_RECOVERY_ATTEMPTS",
			DEFAULT_MAX_RECOVERY_ATTEMPTS,
		);
	const maxAgeMs =
		options.maxAgeMs ??
		positiveIntEnv("OUTBOX_RECOVERY_MAX_AGE_MS", DEFAULT_RECOVERY_MAX_AGE_MS);
	const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
	const cutoff = new Date(now.getTime() - cooldownMs);
	const earliest = new Date(now.getTime() - maxAgeMs);

	const events = await prisma.outboxEvent.findMany({
		where: {
			type: { in: [NOTIFICATION_EMAIL_OUTBOX, ANNOUNCEMENT_EMAIL_OUTBOX] },
			status: OutboxStatus.FAILED,
			permanentFailure: false,
			recoveryAttempts: { lt: maxRecoveryAttempts },
			updatedAt: { lte: cutoff },
			createdAt: { gte: earliest },
		},
		orderBy: { updatedAt: "asc" },
		take: limit,
	});

	let recovered = 0;
	for (const event of events) {
		const updated = await prisma.outboxEvent.updateMany({
			where: {
				id: event.id,
				status: OutboxStatus.FAILED,
				permanentFailure: false,
			},
			data: {
				status: OutboxStatus.PENDING,
				attempts: 0,
				availableAt: now,
				lockedAt: null,
				recoveryAttempts: { increment: 1 },
			},
		});
		if (updated.count > 0) recovered += 1;
	}
	return recovered;
}

/**
 * 处理通知邮件 outbox 批次（worker / cron / 脚本共用）：
 * 默认先补发冷却后的 FAILED 邮件事件、对账卡死公告，再处理 PENDING 批次。
 */
export async function processNotificationEmailOutbox(
	options: ProcessNotificationEmailOutboxOptions = {},
): Promise<ProcessNotificationEmailOutboxResult> {
	let recovered = 0;
	let reconciled = 0;
	if (options.maintenance !== false) {
		const maintenance = options.maintenanceOptions ?? {};
		recovered = await recoverFailedEmailOutboxEvents({
			...maintenance,
			limit: maintenance.limit ?? options.limit,
		});
		const reconciliation = await reconcileStaleAnnouncements({
			now: maintenance.now,
			staleMs:
				maintenance.staleSendingMs ??
				positiveIntEnv(
					"ANNOUNCEMENT_SENDING_STALE_MS",
					DEFAULT_ANNOUNCEMENT_STALE_MS,
				),
		});
		reconciled = reconciliation.reconciled;
	}
	const result = await processOutboxBatch({
		limit: options.limit,
		handlers: {
			[NOTIFICATION_EMAIL_OUTBOX]: handleNotificationEmailEvent,
			[ANNOUNCEMENT_EMAIL_OUTBOX]: handleAnnouncementEmailEvent,
		},
	});
	return { ...result, recovered, reconciled };
}

/** 创建通知后尽力即时投递；失败或进程退出时由 worker / cron 重试与补发 */
export function scheduleNotificationEmailOutbox(): void {
	void processNotificationEmailOutbox({
		limit: 10,
		maintenance: false,
	}).catch((error) => {
		console.warn(
			"[notification] outbox 即时处理失败：",
			error instanceof Error ? error.message : error,
		);
	});
}
