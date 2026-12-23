import type {
	Notification,
	NotificationType,
	Prisma,
} from "#/generated/prisma/client";
import { getPrimaryOwnerUser } from "#/modules/users/infrastructure/users.server";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "#/server/cache/redis.server";
import { getPrisma } from "#/server/db/prisma.server";
import { sendNotificationEmail } from "./email.server";

const UNREAD_CACHE_TTL_SECONDS = 30;

function unreadCacheKey(userId: string): string {
	return `notification:unread:${userId}:s1`;
}

export interface CreateNotificationInput {
	recipientUserId: string;
	type: NotificationType;
	title: string;
	body: string;
	link?: string | null;
	actorUserId?: string | null;
	postId?: string | null;
	metadata?: Prisma.InputJsonValue;
	dedupeKey?: string | null;
	/** 可选覆盖收件人邮箱（默认读取 users.email） */
	recipientEmail?: string | null;
}

export interface NotificationView {
	id: string;
	type: NotificationType;
	title: string;
	body: string;
	link: string | null;
	readAt: string | null;
	createdAt: string;
}

export async function createNotification(
	input: CreateNotificationInput,
): Promise<Notification | null> {
	const prisma = getPrisma();

	if (input.dedupeKey) {
		const existing = await prisma.notification.findUnique({
			where: { dedupeKey: input.dedupeKey },
		});
		if (existing) return existing;
	}

	let notification: Notification;
	try {
		notification = await prisma.notification.create({
			data: {
				recipientUserId: input.recipientUserId,
				type: input.type,
				title: input.title,
				body: input.body,
				link: input.link ?? null,
				actorUserId: input.actorUserId ?? null,
				postId: input.postId ?? null,
				metadata: input.metadata ?? {},
				dedupeKey: input.dedupeKey ?? null,
			},
		});
	} catch (error) {
		if (input.dedupeKey) {
			const raced = await prisma.notification.findUnique({
				where: { dedupeKey: input.dedupeKey },
			});
			if (raced) return raced;
		}
		throw error;
	}

	await deleteCacheKey(unreadCacheKey(input.recipientUserId));

	// best-effort 邮件通知：失败只记录，不影响主流程
	try {
		const recipient = await prisma.user.findUnique({
			where: { id: input.recipientUserId },
			select: { email: true },
		});
		const to = input.recipientEmail || recipient?.email || null;
		if (to) {
			const result = await sendNotificationEmail({
				to,
				subject: input.title,
				title: input.title,
				body: input.body,
				link: input.link,
				type: String(input.type),
				idempotencyKey: `notification/${notification.id}`,
			});
			if (result.status === "sent") {
				await prisma.notification
					.update({
						where: { id: notification.id },
						data: { emailSentAt: new Date(), emailError: null },
					})
					.catch(() => {});
			} else if (result.status === "failed") {
				await prisma.notification
					.update({
						where: { id: notification.id },
						data: { emailError: result.error.slice(0, 500) },
					})
					.catch(() => {});
			} else {
				await prisma.notification
					.update({
						where: { id: notification.id },
						data: { emailError: `skipped: ${result.reason}`.slice(0, 500) },
					})
					.catch(() => {});
			}
		}
	} catch (error) {
		console.warn(
			"[notification] 邮件通知失败：",
			error instanceof Error ? error.message : error,
		);
	}

	return notification;
}

/** 通知所有站长（当前实现取主站长账号），用于审核提交与权限申请 */
export async function notifyOwners(
	input: Omit<CreateNotificationInput, "recipientUserId" | "recipientEmail">,
): Promise<Notification | null> {
	const owner = await getPrimaryOwnerUser();
	const ownerEmail =
		process.env.OWNER_NOTIFICATION_EMAIL?.trim() || owner.email || null;
	return createNotification({
		...input,
		recipientUserId: owner.id,
		recipientEmail: ownerEmail,
	});
}

export async function listNotifications(
	userId: string,
	limit = 20,
): Promise<NotificationView[]> {
	const prisma = getPrisma();
	const rows = await prisma.notification.findMany({
		where: { recipientUserId: userId },
		orderBy: { createdAt: "desc" },
		take: Math.min(Math.max(limit, 1), 50),
	});
	return rows.map((row) => ({
		id: row.id,
		type: row.type,
		title: row.title,
		body: row.body,
		link: row.link,
		readAt: row.readAt?.toISOString() ?? null,
		createdAt: row.createdAt.toISOString(),
	}));
}

export async function getUnreadNotificationCount(
	userId: string,
): Promise<number> {
	const prisma = getPrisma();
	const cacheKey = unreadCacheKey(userId);
	const cached = await cacheGetJson<{ count: number }>(cacheKey);
	if (typeof cached?.count === "number") return cached.count;

	const count = await prisma.notification.count({
		where: { recipientUserId: userId, readAt: null },
	});
	await cacheSetJson(cacheKey, { count }, UNREAD_CACHE_TTL_SECONDS);
	return count;
}

export async function markNotificationRead(
	userId: string,
	notificationId: string,
): Promise<boolean> {
	const prisma = getPrisma();
	const updated = await prisma.notification.updateMany({
		where: { id: notificationId, recipientUserId: userId, readAt: null },
		data: { readAt: new Date() },
	});
	await deleteCacheKey(unreadCacheKey(userId));
	return updated.count > 0;
}

export async function markAllNotificationsRead(
	userId: string,
): Promise<number> {
	const prisma = getPrisma();
	const updated = await prisma.notification.updateMany({
		where: { recipientUserId: userId, readAt: null },
		data: { readAt: new Date() },
	});
	await deleteCacheKey(unreadCacheKey(userId));
	return updated.count;
}
