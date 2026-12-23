import type {
	Notification,
	NotificationType,
	Prisma,
} from "#/generated/prisma/client";
import {
	type Actor,
	assertSignedInActor,
	isSignedInActor,
	requireActorUserId,
} from "#/modules/auth/contracts/actor";
import {
	NOTIFICATION_EMAIL_OUTBOX,
	scheduleNotificationEmailOutbox,
} from "#/modules/notifications/application/outbox.server";
import type { NotificationView } from "#/modules/notifications/contracts/notification";
import { getPrimaryOwnerUser } from "#/modules/users/infrastructure/users.server";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "#/server/cache/redis.server";
import { getPrisma } from "#/server/db/prisma.server";
import { enqueueOutboxEvent } from "#/server/outbox/outbox.server";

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

async function clearUnreadCache(userId: string): Promise<void> {
	try {
		await deleteCacheKey(unreadCacheKey(userId));
	} catch {
		// 缓存不可用不影响通知写入
	}
}

/**
 * 写入站内通知，并在同一事务内写入邮件 outbox 事件。
 * 邮件由 outbox worker / cron 异步投递，发送失败不阻塞主流程。
 */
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
		notification = await prisma.$transaction(async (tx) => {
			const created = await tx.notification.create({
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
			await enqueueOutboxEvent(tx, {
				type: NOTIFICATION_EMAIL_OUTBOX,
				aggregateType: "notification",
				aggregateId: created.id,
				payload: {
					notificationId: created.id,
					recipientEmail: input.recipientEmail ?? null,
				},
			});
			return created;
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

	await clearUnreadCache(input.recipientUserId);
	scheduleNotificationEmailOutbox();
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
		type: row.type as NotificationView["type"],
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
	await clearUnreadCache(userId);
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
	await clearUnreadCache(userId);
	return updated.count;
}

export async function getNotificationSummaryForActor(actor: Actor, limit = 20) {
	if (!isSignedInActor(actor)) {
		return { signedIn: false as const, items: [] as NotificationView[] };
	}
	if (!actor.userId) {
		return {
			signedIn: true as const,
			items: [] as NotificationView[],
			unread: 0,
		};
	}
	const [items, unread] = await Promise.all([
		listNotifications(actor.userId, limit),
		getUnreadNotificationCount(actor.userId),
	]);
	return { signedIn: true as const, items, unread };
}

export async function getUnreadNotificationCountForActor(
	actor: Actor,
): Promise<number> {
	if (!isSignedInActor(actor) || !actor.userId) return 0;
	return getUnreadNotificationCount(actor.userId);
}

export async function markNotificationReadForActor(
	actor: Actor,
	notificationId: string,
): Promise<boolean> {
	assertSignedInActor(actor, "请先登录");
	const userId = requireActorUserId(actor);
	return markNotificationRead(userId, notificationId);
}

export async function markAllNotificationsReadForActor(
	actor: Actor,
): Promise<number> {
	assertSignedInActor(actor, "请先登录");
	const userId = requireActorUserId(actor);
	return markAllNotificationsRead(userId);
}
