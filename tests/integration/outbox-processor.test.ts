import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { OutboxStatus } from "@dam/server-kit/generated/prisma/client";
import { OutboxPermanentError } from "@dam/server-kit/outbox/errors.server";
import { processOutboxBatch } from "@dam/server-kit/outbox/outbox.server";

const getPrismaMock = rstest.mocked(getPrisma);
const NOW = new Date("2027-01-01T12:00:00.000Z");

function createPrismaMock() {
	return {
		outboxEvent: {
			updateMany: rstest.fn(),
			findMany: rstest.fn(),
			update: rstest.fn(),
		},
	};
}

let prisma: ReturnType<typeof createPrismaMock>;

function makeEvent(overrides: Record<string, unknown> = {}) {
	return {
		id: "evt-1",
		type: "notification.email",
		aggregateType: null,
		aggregateId: null,
		payload: {},
		status: OutboxStatus.PENDING,
		attempts: 0,
		maxAttempts: 5,
		recoveryAttempts: 0,
		permanentFailure: false,
		availableAt: NOW,
		lockedAt: null,
		processedAt: null,
		lastError: null,
		createdAt: NOW,
		updatedAt: NOW,
		...overrides,
	};
}

beforeEach(() => {
	rstest.clearAllMocks();
	prisma = createPrismaMock();
	getPrismaMock.mockReturnValue(prisma as never);
	prisma.outboxEvent.updateMany
		.mockResolvedValueOnce({ count: 0 })
		.mockResolvedValue({ count: 1 });
	prisma.outboxEvent.update.mockResolvedValue({});
});

describe("processOutboxBatch", () => {
	test("publishes successful events", async () => {
		prisma.outboxEvent.findMany.mockResolvedValue([makeEvent()]);
		const handler = rstest.fn().mockResolvedValue(undefined);
		const result = await processOutboxBatch({
			now: NOW,
			handlers: { "notification.email": handler },
		});
		expect(result).toMatchObject({ picked: 1, published: 1, failed: 0 });
		expect(prisma.outboxEvent.update).toHaveBeenCalledWith({
			where: { id: "evt-1" },
			data: expect.objectContaining({
				status: OutboxStatus.PUBLISHED,
				lockedAt: null,
				lastError: null,
			}),
		});
	});

	test("requeues retryable failures with backoff and exhausts to FAILED", async () => {
		prisma.outboxEvent.findMany.mockResolvedValue([makeEvent()]);
		const handler = rstest.fn().mockRejectedValue(new Error("resend down"));
		const pendingResult = await processOutboxBatch({
			now: NOW,
			handlers: { "notification.email": handler },
		});
		expect(pendingResult.failed).toBe(1);
		expect(prisma.outboxEvent.update).toHaveBeenLastCalledWith({
			where: { id: "evt-1" },
			data: expect.objectContaining({
				status: OutboxStatus.PENDING,
				lastError: "resend down",
				lockedAt: null,
				availableAt: expect.any(Date),
			}),
		});
		const retryData = prisma.outboxEvent.update.mock.calls[0]?.[0] as {
			data: { permanentFailure?: boolean };
		};
		expect(retryData.data.permanentFailure).toBeUndefined();

		rstest.clearAllMocks();
		prisma.outboxEvent.updateMany
			.mockResolvedValueOnce({ count: 0 })
			.mockResolvedValue({ count: 1 });
		prisma.outboxEvent.update.mockResolvedValue({});
		prisma.outboxEvent.findMany.mockResolvedValue([
			makeEvent({ attempts: 4, maxAttempts: 5 }),
		]);
		await processOutboxBatch({
			now: NOW,
			handlers: { "notification.email": handler },
		});
		expect(prisma.outboxEvent.update).toHaveBeenLastCalledWith({
			where: { id: "evt-1" },
			data: expect.objectContaining({
				status: OutboxStatus.FAILED,
				lastError: "resend down",
				lockedAt: null,
			}),
		});
		const exhaustedData = prisma.outboxEvent.update.mock.calls[0]?.[0] as {
			data: { permanentFailure?: boolean; availableAt?: Date };
		};
		expect(exhaustedData.data.permanentFailure).toBeUndefined();
		expect(exhaustedData.data.availableAt).toBeUndefined();
	});

	test("marks permanent errors as failed without retrying", async () => {
		prisma.outboxEvent.findMany.mockResolvedValue([makeEvent()]);
		const handler = rstest
			.fn()
			.mockRejectedValue(new OutboxPermanentError("invalid payload"));
		await processOutboxBatch({
			now: NOW,
			handlers: { "notification.email": handler },
		});
		expect(prisma.outboxEvent.update).toHaveBeenCalledWith({
			where: { id: "evt-1" },
			data: expect.objectContaining({
				status: OutboxStatus.FAILED,
				permanentFailure: true,
				lastError: "invalid payload",
			}),
		});
	});

	test("marks unknown event types as permanent failures", async () => {
		prisma.outboxEvent.findMany.mockResolvedValue([
			makeEvent({ type: "unknown.event" }),
		]);
		const result = await processOutboxBatch({
			now: NOW,
			handlers: {},
		});
		expect(result).toMatchObject({ picked: 1, published: 0, failed: 1 });
		expect(prisma.outboxEvent.update).toHaveBeenCalledWith({
			where: { id: "evt-1" },
			data: expect.objectContaining({
				status: OutboxStatus.FAILED,
				permanentFailure: true,
				lastError: "Unknown outbox event type: unknown.event",
			}),
		});
	});
});
