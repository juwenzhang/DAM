import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/notifications/outbox.server", () => ({
	NOTIFICATION_EMAIL_OUTBOX: "notification.email",
	scheduleNotificationEmailOutbox: rstest.fn(),
}));

rstest.mock("#/modules/users/infrastructure/users.server", () => ({
	getPrimaryOwnerUser: rstest.fn(),
}));

rstest.mock("@dam/server-kit/cache/redis.server", () => ({
	cacheGetJson: rstest.fn(),
	cacheSetJson: rstest.fn(),
	deleteCacheKey: rstest.fn(),
}));

rstest.mock("@dam/server-kit/outbox/outbox.server", () => ({
	enqueueOutboxEvent: rstest.fn(),
}));

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import {
	NOTIFICATION_EMAIL_OUTBOX,
	scheduleNotificationEmailOutbox,
} from "@dam/notifications/outbox.server";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "@dam/server-kit/cache/redis.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { NotificationType } from "@dam/server-kit/generated/prisma/client";
import { enqueueOutboxEvent } from "@dam/server-kit/outbox/outbox.server";
import {
	createNotification,
	getNotificationSummaryForActor,
	getUnreadNotificationCount,
	getUnreadNotificationCountForActor,
	listNotifications,
	markAllNotificationsRead,
	markAllNotificationsReadForActor,
	markNotificationRead,
	markNotificationReadForActor,
	notifyOwners,
	notifyUserRegistered,
} from "#/modules/notifications/application/notification.service.server";
import { getPrimaryOwnerUser } from "#/modules/users/infrastructure/users.server";
import {
	emptyActor,
	ownerActor,
	standardViewer,
} from "../helpers/api-v1-route";

const getPrismaMock = rstest.mocked(getPrisma);
const getPrimaryOwnerUserMock = rstest.mocked(getPrimaryOwnerUser);
const cacheGetJsonMock = rstest.mocked(cacheGetJson);
const cacheSetJsonMock = rstest.mocked(cacheSetJson);
const deleteCacheKeyMock = rstest.mocked(deleteCacheKey);
const enqueueOutboxEventMock = rstest.mocked(enqueueOutboxEvent);
const scheduleNotificationEmailOutboxMock = rstest.mocked(
	scheduleNotificationEmailOutbox,
);

interface PrismaMock {
	notification: {
		findUnique: ReturnType<typeof rstest.fn>;
		findMany: ReturnType<typeof rstest.fn>;
		count: ReturnType<typeof rstest.fn>;
		create: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
		updateMany: ReturnType<typeof rstest.fn>;
	};
	$transaction: ReturnType<typeof rstest.fn>;
}

function createPrismaMock(): PrismaMock {
	const prisma: PrismaMock = {
		notification: {
			findUnique: rstest.fn(),
			findMany: rstest.fn(),
			count: rstest.fn(),
			create: rstest.fn(),
			update: rstest.fn(),
			updateMany: rstest.fn(),
		},
		$transaction: rstest.fn(),
	};
	prisma.$transaction.mockImplementation(async (arg: unknown) =>
		typeof arg === "function"
			? (arg as (tx: PrismaMock) => Promise<unknown>)(prisma)
			: Promise.all(arg as unknown[]),
	);
	return prisma;
}

function notificationRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "notification-1",
		recipientUserId: "user-1",
		type: NotificationType.POST_APPROVED,
		title: "Title",
		body: "Body",
		link: "/blog/hello",
		actorUserId: null,
		postId: null,
		metadata: {},
		dedupeKey: null,
		readAt: null as Date | null,
		emailSentAt: null as Date | null,
		emailError: null as string | null,
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		...overrides,
	};
}

describe("notification service", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		prisma.notification.create.mockResolvedValue(notificationRow());
		prisma.notification.findUnique.mockResolvedValue(null);
		prisma.notification.findMany.mockResolvedValue([]);
		prisma.notification.count.mockResolvedValue(0);
		prisma.notification.updateMany.mockResolvedValue({ count: 0 });
		prisma.notification.update.mockResolvedValue({});
		cacheGetJsonMock.mockResolvedValue(null);
		cacheSetJsonMock.mockResolvedValue(undefined);
		deleteCacheKeyMock.mockResolvedValue(undefined);
		enqueueOutboxEventMock.mockResolvedValue({} as never);
		getPrimaryOwnerUserMock.mockResolvedValue({
			id: "owner-1",
			email: "owner@example.com",
		} as never);
	});

	test("createNotification returns existing notification for duplicate dedupeKey", async () => {
		const existing = notificationRow({ id: "existing", dedupeKey: "k1" });
		prisma.notification.findUnique.mockResolvedValue(existing);

		const result = await createNotification({
			recipientUserId: "user-1",
			type: NotificationType.POST_APPROVED,
			title: "t",
			body: "b",
			dedupeKey: "k1",
		});

		expect(result).toBe(existing);
		expect(prisma.$transaction).not.toHaveBeenCalled();
		expect(enqueueOutboxEventMock).not.toHaveBeenCalled();
	});

	test("createNotification writes notification + outbox in transaction and clears cache", async () => {
		const created = await createNotification({
			recipientUserId: "user-1",
			type: NotificationType.POST_SUBMITTED,
			title: "Title",
			body: "Body",
			link: "/review",
			actorUserId: "author-1",
			postId: "post-1",
			metadata: { slug: "hello" },
			dedupeKey: "post-submitted",
			recipientEmail: "custom@example.com",
		});

		expect(created?.id).toBe("notification-1");
		expect(prisma.notification.findUnique).toHaveBeenCalledWith({
			where: { dedupeKey: "post-submitted" },
		});
		expect(prisma.notification.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				recipientUserId: "user-1",
				type: NotificationType.POST_SUBMITTED,
				link: "/review",
				actorUserId: "author-1",
				postId: "post-1",
				metadata: { slug: "hello" },
				dedupeKey: "post-submitted",
			}),
		});
		expect(enqueueOutboxEventMock).toHaveBeenCalledWith(prisma, {
			type: NOTIFICATION_EMAIL_OUTBOX,
			aggregateType: "notification",
			aggregateId: "notification-1",
			payload: {
				notificationId: "notification-1",
				recipientEmail: "custom@example.com",
			},
		});
		expect(deleteCacheKeyMock).toHaveBeenCalledWith(
			"notification:unread:user-1:s1",
		);
		expect(scheduleNotificationEmailOutboxMock).toHaveBeenCalledTimes(1);
	});

	test("createNotification recovers from transaction race when dedupe existed", async () => {
		const raced = notificationRow({ id: "raced", dedupeKey: "race" });
		prisma.$transaction.mockRejectedValueOnce(new Error("unique conflict"));
		prisma.notification.findUnique
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce(raced);

		const result = await createNotification({
			recipientUserId: "user-1",
			type: NotificationType.POST_APPROVED,
			title: "t",
			body: "b",
			dedupeKey: "race",
		});
		expect(result).toBe(raced);
		expect(scheduleNotificationEmailOutboxMock).not.toHaveBeenCalled();
	});

	test("createNotification rethrows when transaction fails without dedupe", async () => {
		prisma.$transaction.mockRejectedValueOnce(new Error("db down"));
		await expect(
			createNotification({
				recipientUserId: "user-1",
				type: NotificationType.POST_APPROVED,
				title: "t",
				body: "b",
			}),
		).rejects.toThrow("db down");
	});

	test("notifyOwners targets primary owner and notifyUserRegistered creates welcome notification", async () => {
		await notifyOwners({
			type: NotificationType.PERMISSION_REQUESTED,
			title: "申请",
			body: "body",
		});
		expect(prisma.notification.create).toHaveBeenCalledWith({
			data: expect.objectContaining({ recipientUserId: "owner-1" }),
		});
		const payload = enqueueOutboxEventMock.mock.calls[0][1] as unknown as {
			payload: { recipientEmail: string | null };
		};
		expect(payload.payload.recipientEmail).toBe("owner@example.com");

		await notifyUserRegistered({
			id: "user-9",
			name: "New User",
			githubLogin: "newbie",
		});
		expect(prisma.notification.create).toHaveBeenLastCalledWith({
			data: expect.objectContaining({
				recipientUserId: "user-9",
				type: NotificationType.USER_REGISTERED,
				title: "欢迎加入 DAM，New User",
				link: "/",
				dedupeKey: "user-registered:user-9",
			}),
		});
	});

	test("listNotifications clamps limits and maps rows", async () => {
		prisma.notification.findMany.mockResolvedValue([
			notificationRow({ readAt: new Date("2026-01-02T00:00:00.000Z") }),
			notificationRow({ id: "notification-2", readAt: null }),
		]);

		const items = await listNotifications("user-1", 999);
		expect(prisma.notification.findMany).toHaveBeenCalledWith({
			where: { recipientUserId: "user-1" },
			orderBy: { createdAt: "desc" },
			take: 50,
		});
		expect(items).toEqual([
			expect.objectContaining({
				id: "notification-1",
				readAt: "2026-01-02T00:00:00.000Z",
				createdAt: "2026-01-01T00:00:00.000Z",
			}),
			expect.objectContaining({ id: "notification-2", readAt: null }),
		]);

		await listNotifications("user-1", 0);
		expect(prisma.notification.findMany).toHaveBeenLastCalledWith(
			expect.objectContaining({ take: 1 }),
		);
	});

	test("getUnreadNotificationCount uses cache then database with TTL", async () => {
		cacheGetJsonMock.mockResolvedValueOnce({ count: 7 });
		await expect(getUnreadNotificationCount("user-1")).resolves.toBe(7);
		expect(prisma.notification.count).not.toHaveBeenCalled();

		cacheGetJsonMock.mockResolvedValueOnce({ count: "bad" });
		prisma.notification.count.mockResolvedValueOnce(3);
		await expect(getUnreadNotificationCount("user-1")).resolves.toBe(3);
		expect(cacheSetJsonMock).toHaveBeenCalledWith(
			"notification:unread:user-1:s1",
			{ count: 3 },
			30,
		);
	});

	test("mark read helpers update rows and clear cache", async () => {
		prisma.notification.updateMany
			.mockResolvedValueOnce({ count: 0 })
			.mockResolvedValueOnce({ count: 1 })
			.mockResolvedValueOnce({ count: 4 });

		await expect(
			markNotificationRead("user-1", "notification-1"),
		).resolves.toBe(false);
		await expect(
			markNotificationRead("user-1", "notification-1"),
		).resolves.toBe(true);
		expect(prisma.notification.updateMany).toHaveBeenLastCalledWith({
			where: {
				id: "notification-1",
				recipientUserId: "user-1",
				readAt: null,
			},
			data: { readAt: expect.any(Date) },
		});
		expect(deleteCacheKeyMock).toHaveBeenCalledWith(
			"notification:unread:user-1:s1",
		);

		await expect(markAllNotificationsRead("user-1")).resolves.toBe(4);
		expect(prisma.notification.updateMany).toHaveBeenLastCalledWith({
			where: { recipientUserId: "user-1", readAt: null },
			data: { readAt: expect.any(Date) },
		});
	});

	test("actor helpers enforce sign-in and linked user id", async () => {
		await expect(getNotificationSummaryForActor(emptyActor())).resolves.toEqual(
			{ signedIn: false, items: [] },
		);
		await expect(
			getNotificationSummaryForActor({
				...standardViewer,
				userId: undefined,
				identityId: "gh-1",
			}),
		).resolves.toEqual({ signedIn: true, items: [], unread: 0 });
		await expect(
			getUnreadNotificationCountForActor(emptyActor()),
		).resolves.toBe(0);
		await expect(
			getUnreadNotificationCountForActor({
				...standardViewer,
				userId: undefined,
			}),
		).resolves.toBe(0);
		await expect(
			markNotificationReadForActor(emptyActor(), "notification-1"),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(
			markNotificationReadForActor(
				{ ...standardViewer, userId: undefined, identityId: "gh-1" },
				"notification-1",
			),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(
			markAllNotificationsReadForActor(emptyActor()),
		).rejects.toBeInstanceOf(ActorForbiddenError);

		prisma.notification.findMany.mockResolvedValue([]);
		cacheGetJsonMock.mockResolvedValue({ count: 2 });
		prisma.notification.updateMany.mockResolvedValueOnce({ count: 1 });
		await expect(
			getNotificationSummaryForActor(standardViewer, 5),
		).resolves.toEqual({ signedIn: true, items: [], unread: 2 });
		await expect(
			markNotificationReadForActor(standardViewer, "notification-1"),
		).resolves.toBe(true);
		await expect(markAllNotificationsReadForActor(ownerActor)).resolves.toBe(0);
	});
});
