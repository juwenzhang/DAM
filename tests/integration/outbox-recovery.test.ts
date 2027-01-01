import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import {
	reconcileStaleAnnouncements,
	retryFailedAnnouncementEmails,
} from "@dam/notifications/announcement.server";
import { recoverFailedEmailOutboxEvents } from "@dam/notifications/outbox.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	AnnouncementRecipientStatus,
	AnnouncementStatus,
	OutboxStatus,
} from "@dam/server-kit/generated/prisma/client";

const getPrismaMock = rstest.mocked(getPrisma);
const NOW = new Date("2027-01-01T12:00:00.000Z");

function createPrismaMock() {
	return {
		outboxEvent: {
			findMany: rstest.fn(),
			updateMany: rstest.fn(),
			count: rstest.fn(),
		},
		announcement: {
			findMany: rstest.fn(),
			update: rstest.fn(),
		},
		announcementRecipient: {
			findMany: rstest.fn(),
			updateMany: rstest.fn(),
			count: rstest.fn(),
		},
	};
}

let prisma: ReturnType<typeof createPrismaMock>;

beforeEach(() => {
	rstest.clearAllMocks();
	prisma = createPrismaMock();
	getPrismaMock.mockReturnValue(prisma as never);
	prisma.outboxEvent.findMany.mockResolvedValue([]);
	prisma.outboxEvent.updateMany.mockResolvedValue({ count: 1 });
	prisma.outboxEvent.count.mockResolvedValue(0);
	prisma.announcement.findMany.mockResolvedValue([]);
	prisma.announcement.update.mockResolvedValue({});
	prisma.announcementRecipient.findMany.mockResolvedValue([]);
	prisma.announcementRecipient.updateMany.mockResolvedValue({ count: 0 });
	prisma.announcementRecipient.count.mockResolvedValue(0);
});

describe("recoverFailedEmailOutboxEvents", () => {
	test("requeues cooled-down failed email events with atomic updates", async () => {
		prisma.outboxEvent.findMany.mockResolvedValue([
			{ id: "evt-1" },
			{ id: "evt-2" },
		]);
		prisma.outboxEvent.updateMany
			.mockResolvedValueOnce({ count: 1 })
			.mockResolvedValueOnce({ count: 0 });

		const recovered = await recoverFailedEmailOutboxEvents({
			now: NOW,
			cooldownMs: 600_000,
			maxRecoveryAttempts: 2,
			maxAgeMs: 3_600_000,
			limit: 5,
		});

		expect(recovered).toBe(1);
		expect(prisma.outboxEvent.findMany).toHaveBeenCalledWith({
			where: {
				type: { in: ["notification.email", "announcement.email"] },
				status: OutboxStatus.FAILED,
				permanentFailure: false,
				recoveryAttempts: { lt: 2 },
				updatedAt: { lte: new Date(NOW.getTime() - 600_000) },
				createdAt: { gte: new Date(NOW.getTime() - 3_600_000) },
			},
			orderBy: { updatedAt: "asc" },
			take: 5,
		});
		expect(prisma.outboxEvent.updateMany).toHaveBeenNthCalledWith(1, {
			where: {
				id: "evt-1",
				status: OutboxStatus.FAILED,
				permanentFailure: false,
			},
			data: {
				status: OutboxStatus.PENDING,
				attempts: 0,
				availableAt: NOW,
				lockedAt: null,
				recoveryAttempts: { increment: 1 },
			},
		});
		expect(prisma.outboxEvent.updateMany).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				where: expect.objectContaining({ id: "evt-2" }),
			}),
		);
	});

	test("reads env overrides and clamps limit", async () => {
		process.env.OUTBOX_RETRY_COOLDOWN_MS = "120000";
		process.env.OUTBOX_MAX_RECOVERY_ATTEMPTS = "5";
		process.env.OUTBOX_RECOVERY_MAX_AGE_MS = "86400000";
		try {
			await recoverFailedEmailOutboxEvents({ now: NOW, limit: 999 });
			const args = prisma.outboxEvent.findMany.mock.calls[0]?.[0] as {
				where: {
					recoveryAttempts: { lt: number };
					updatedAt: { lte: Date };
					createdAt: { gte: Date };
				};
				take: number;
			};
			expect(args.take).toBe(100);
			expect(args.where.recoveryAttempts).toEqual({ lt: 5 });
			expect(args.where.updatedAt).toEqual({
				lte: new Date(NOW.getTime() - 120000),
			});
			expect(args.where.createdAt).toEqual({
				gte: new Date(NOW.getTime() - 86_400_000),
			});
		} finally {
			delete process.env.OUTBOX_RETRY_COOLDOWN_MS;
			delete process.env.OUTBOX_MAX_RECOVERY_ATTEMPTS;
			delete process.env.OUTBOX_RECOVERY_MAX_AGE_MS;
		}
	});
});

describe("reconcileStaleAnnouncements", () => {
	test("skips stale sending announcements that still have active email events", async () => {
		prisma.announcement.findMany.mockResolvedValue([{ id: "ann-1" }]);
		prisma.outboxEvent.count.mockResolvedValue(1);

		const result = await reconcileStaleAnnouncements({
			now: NOW,
			staleMs: 1000,
			limit: 5,
		});

		expect(result).toEqual({ reconciled: 0, failedRecipients: 0 });
		expect(prisma.announcement.findMany).toHaveBeenCalledWith({
			where: {
				status: AnnouncementStatus.SENDING,
				updatedAt: { lte: new Date(NOW.getTime() - 1000) },
			},
			orderBy: { updatedAt: "asc" },
			take: 5,
		});
		expect(prisma.outboxEvent.count).toHaveBeenCalledWith({
			where: {
				type: "announcement.email",
				aggregateId: "ann-1",
				status: { in: [OutboxStatus.PENDING, OutboxStatus.PROCESSING] },
			},
		});
		expect(prisma.announcementRecipient.updateMany).not.toHaveBeenCalled();
		expect(prisma.announcement.update).not.toHaveBeenCalled();
	});

	test("fails leftover pending recipients and refreshes announcement state", async () => {
		prisma.announcement.findMany.mockResolvedValue([{ id: "ann-1" }]);
		prisma.outboxEvent.count.mockResolvedValue(0);
		prisma.announcementRecipient.updateMany.mockResolvedValue({ count: 2 });
		prisma.announcementRecipient.count
			.mockResolvedValueOnce(3)
			.mockResolvedValueOnce(1)
			.mockResolvedValueOnce(0)
			.mockResolvedValueOnce(2)
			.mockResolvedValueOnce(0);

		const result = await reconcileStaleAnnouncements({
			now: NOW,
			staleMs: 1000,
		});

		expect(result).toEqual({ reconciled: 1, failedRecipients: 2 });
		expect(prisma.announcementRecipient.updateMany).toHaveBeenCalledWith({
			where: {
				announcementId: "ann-1",
				status: AnnouncementRecipientStatus.PENDING,
			},
			data: {
				status: AnnouncementRecipientStatus.FAILED,
				error: "sending interrupted",
			},
		});
		expect(prisma.announcement.update).toHaveBeenCalledWith({
			where: { id: "ann-1" },
			data: expect.objectContaining({
				status: AnnouncementStatus.SENT,
				sentCount: 1,
				failedCount: 2,
			}),
		});
	});

	test("marks interrupted announcements without recipients as failed", async () => {
		prisma.announcement.findMany.mockResolvedValue([{ id: "ann-empty" }]);
		prisma.outboxEvent.count.mockResolvedValue(0);
		prisma.announcementRecipient.updateMany.mockResolvedValue({ count: 0 });
		prisma.announcementRecipient.count.mockResolvedValue(0);

		const result = await reconcileStaleAnnouncements({
			now: NOW,
			staleMs: 1000,
		});

		expect(result).toEqual({ reconciled: 1, failedRecipients: 0 });
		expect(prisma.announcement.update).toHaveBeenCalledWith({
			where: { id: "ann-empty" },
			data: { status: AnnouncementStatus.FAILED },
		});
	});
});

describe("retryFailedAnnouncementEmails", () => {
	test("requeues only the latest failed event per unsent recipient", async () => {
		prisma.outboxEvent.findMany.mockResolvedValue([
			{ id: "evt-new", payload: { recipientId: "rec-1" } },
			{ id: "evt-old", payload: { recipientId: "rec-1" } },
			{ id: "evt-2", payload: { recipientId: "rec-2" } },
			{ id: "evt-bad", payload: {} },
		]);
		prisma.announcementRecipient.findMany.mockResolvedValue([
			{ id: "rec-1", status: AnnouncementRecipientStatus.FAILED },
			{ id: "rec-2", status: AnnouncementRecipientStatus.SENT },
		]);
		prisma.outboxEvent.updateMany.mockResolvedValue({ count: 1 });
		prisma.announcementRecipient.updateMany.mockResolvedValue({ count: 1 });
		prisma.announcementRecipient.count
			.mockResolvedValueOnce(1)
			.mockResolvedValueOnce(0)
			.mockResolvedValueOnce(0)
			.mockResolvedValueOnce(1);

		const requeued = await retryFailedAnnouncementEmails("ann-1", NOW);

		expect(requeued).toBe(1);
		expect(prisma.outboxEvent.findMany).toHaveBeenCalledWith({
			where: {
				type: "announcement.email",
				aggregateId: "ann-1",
				status: OutboxStatus.FAILED,
			},
			orderBy: { updatedAt: "desc" },
		});
		expect(prisma.announcementRecipient.findMany).toHaveBeenCalledWith({
			where: {
				announcementId: "ann-1",
				id: { in: ["rec-1", "rec-2"] },
			},
			select: { id: true, status: true },
		});
		expect(prisma.outboxEvent.updateMany).toHaveBeenCalledWith({
			where: {
				id: { in: ["evt-new"] },
				status: OutboxStatus.FAILED,
			},
			data: {
				status: OutboxStatus.PENDING,
				attempts: 0,
				recoveryAttempts: 0,
				permanentFailure: false,
				availableAt: NOW,
				lockedAt: null,
			},
		});
		expect(prisma.announcementRecipient.updateMany).toHaveBeenCalledWith({
			where: { id: { in: ["rec-1"] } },
			data: { status: AnnouncementRecipientStatus.PENDING, error: null },
		});
		expect(prisma.announcement.update).toHaveBeenCalledWith(
			expect.objectContaining({
				where: { id: "ann-1" },
				data: expect.objectContaining({ status: AnnouncementStatus.SENDING }),
			}),
		);
	});

	test("returns zero when no failed events or unsent recipients exist", async () => {
		expect(await retryFailedAnnouncementEmails("ann-1", NOW)).toBe(0);
		expect(prisma.announcementRecipient.findMany).not.toHaveBeenCalled();

		prisma.outboxEvent.findMany.mockResolvedValue([
			{ id: "evt-1", payload: { recipientId: "rec-1" } },
		]);
		prisma.announcementRecipient.findMany.mockResolvedValue([
			{ id: "rec-1", status: AnnouncementRecipientStatus.SENT },
		]);
		expect(await retryFailedAnnouncementEmails("ann-1", NOW)).toBe(0);
		expect(prisma.outboxEvent.updateMany).not.toHaveBeenCalled();
		expect(prisma.announcementRecipient.updateMany).not.toHaveBeenCalled();
	});
});
