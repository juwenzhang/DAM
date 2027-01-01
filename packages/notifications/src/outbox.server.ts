import { getPrisma } from "@dam/server-kit/db/prisma.server";
import type { OutboxEvent } from "@dam/server-kit/generated/prisma/client";
import {
	type ProcessOutboxBatchResult,
	processOutboxBatch,
} from "@dam/server-kit/outbox/outbox.server";
import { z } from "zod";
import {
	ANNOUNCEMENT_EMAIL_OUTBOX,
	handleAnnouncementEmailEvent,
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
		throw new Error("invalid notification.email outbox payload");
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
		throw new Error(result.error);
	}
	await prisma.notification
		.update({
			where: { id: notification.id },
			data: { emailError: `skipped: ${result.reason}`.slice(0, 500) },
		})
		.catch(() => {});
}

/** 处理通知邮件 outbox 批次（worker / cron / 创建后即时触发共用） */
export async function processNotificationEmailOutbox(
	options: { limit?: number } = {},
): Promise<ProcessOutboxBatchResult> {
	return processOutboxBatch({
		limit: options.limit,
		handlers: {
			[NOTIFICATION_EMAIL_OUTBOX]: handleNotificationEmailEvent,
			[ANNOUNCEMENT_EMAIL_OUTBOX]: handleAnnouncementEmailEvent,
		},
	});
}

/** 创建通知后尽力即时投递；失败或进程退出时由 cron / 脚本重试 */
export function scheduleNotificationEmailOutbox(): void {
	void processNotificationEmailOutbox({ limit: 10 }).catch((error) => {
		console.warn(
			"[notification] outbox 即时处理失败：",
			error instanceof Error ? error.message : error,
		);
	});
}
