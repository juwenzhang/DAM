import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("#/modules/notifications/infrastructure/email.server", () => ({
	sendNotificationEmail: rstest.fn(),
}));

rstest.mock("#/server/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

rstest.mock("#/server/outbox/outbox.server", () => ({
	processOutboxBatch: rstest.fn(),
}));

import type { OutboxEvent } from "#/generated/prisma/client";
import {
	NOTIFICATION_EMAIL_OUTBOX,
	processNotificationEmailOutbox,
	scheduleNotificationEmailOutbox,
} from "#/modules/notifications/application/outbox.server";
import { sendNotificationEmail } from "#/modules/notifications/infrastructure/email.server";
import { getPrisma } from "#/server/db/prisma.server";
import { processOutboxBatch } from "#/server/outbox/outbox.server";

const sendNotificationEmailMock = rstest.mocked(sendNotificationEmail);
const getPrismaMock = rstest.mocked(getPrisma);
const processOutboxBatchMock = rstest.mocked(processOutboxBatch);

interface PrismaMock {
	notification: {
		findUnique: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
	};
}

function createPrismaMock(): PrismaMock {
	return {
		notification: {
			findUnique: rstest.fn(),
			update: rstest.fn(),
		},
	};
}

type OutboxHandler = (event: OutboxEvent) => Promise<void>;

async function loadHandler(): Promise<OutboxHandler> {
	processOutboxBatchMock.mockResolvedValue({
		processed: 0,
		succeeded: 0,
		failed: 0,
		skipped: 0,
	} as never);
	await processNotificationEmailOutbox({ limit: 5 });
	const args = processOutboxBatchMock.mock.calls[0]?.[0] as {
		limit?: number;
		handlers: Record<string, OutboxHandler>;
	};
	expect(args.limit).toBe(5);
	return args.handlers[NOTIFICATION_EMAIL_OUTBOX];
}

function event(payload: unknown): OutboxEvent {
	return { payload } as OutboxEvent;
}

describe("notification email outbox", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		prisma.notification.update.mockResolvedValue({});
		sendNotificationEmailMock.mockResolvedValue({ status: "sent" } as never);
	});

	test("registers the notification.email handler and forwards limit", async () => {
		const handler = await loadHandler();
		expect(typeof handler).toBe("function");
		expect(processOutboxBatchMock).toHaveBeenCalledWith({
			limit: 5,
			handlers: { [NOTIFICATION_EMAIL_OUTBOX]: handler },
		});
	});

	test("rejects invalid payloads and ignores missing notifications", async () => {
		const handler = await loadHandler();
		await expect(handler(event({ notificationId: "" }))).rejects.toThrow(
			"invalid notification.email outbox payload",
		);

		prisma.notification.findUnique.mockResolvedValueOnce(null);
		await expect(
			handler(event({ notificationId: "notification-1" })),
		).resolves.toBeUndefined();
		expect(sendNotificationEmailMock).not.toHaveBeenCalled();
	});

	test("marks notification as skipped when no recipient email exists", async () => {
		const handler = await loadHandler();
		prisma.notification.findUnique.mockResolvedValue({
			id: "notification-1",
			title: "Title",
			body: "Body",
			link: "/blog/hello",
			type: "POST_APPROVED",
			recipient: { email: null },
		});

		await handler(event({ notificationId: "notification-1" }));
		expect(sendNotificationEmailMock).not.toHaveBeenCalled();
		expect(prisma.notification.update).toHaveBeenCalledWith({
			where: { id: "notification-1" },
			data: { emailError: "skipped: no_recipient" },
		});
	});

	test("sends email with fallback recipient email and records sent timestamp", async () => {
		const handler = await loadHandler();
		prisma.notification.findUnique.mockResolvedValue({
			id: "notification-1",
			title: "Title",
			body: "Body",
			link: "/blog/hello",
			type: "POST_APPROVED",
			recipient: { email: "recipient@example.com" },
		});

		await handler(event({ notificationId: "notification-1" }));
		expect(sendNotificationEmailMock).toHaveBeenCalledWith({
			to: "recipient@example.com",
			subject: "Title",
			title: "Title",
			body: "Body",
			link: "/blog/hello",
			type: "POST_APPROVED",
			idempotencyKey: "notification/notification-1",
		});
		expect(prisma.notification.update).toHaveBeenCalledWith({
			where: { id: "notification-1" },
			data: { emailSentAt: expect.any(Date), emailError: null },
		});
	});

	test("prefers payload recipientEmail and truncates skipped reason", async () => {
		const handler = await loadHandler();
		prisma.notification.findUnique.mockResolvedValue({
			id: "notification-1",
			title: "Title",
			body: "Body",
			link: null,
			type: "POST_APPROVED",
			recipient: { email: "db@example.com" },
		});
		sendNotificationEmailMock.mockResolvedValueOnce({
			status: "skipped",
			reason: "x".repeat(600),
		} as never);

		await handler(
			event({
				notificationId: "notification-1",
				recipientEmail: "override@example.com",
			}),
		);
		expect(sendNotificationEmailMock).toHaveBeenCalledWith(
			expect.objectContaining({ to: "override@example.com" }),
		);
		const updateArg = prisma.notification.update.mock.calls[0][0] as {
			data: { emailError: string };
		};
		expect(updateArg.data.emailError).toMatch(/^skipped: x+$/);
		expect(updateArg.data.emailError.length).toBeLessThanOrEqual(500);
	});

	test("records failed send error and rethrows for retry", async () => {
		const handler = await loadHandler();
		prisma.notification.findUnique.mockResolvedValue({
			id: "notification-1",
			title: "Title",
			body: "Body",
			link: null,
			type: "POST_APPROVED",
			recipient: { email: "recipient@example.com" },
		});
		sendNotificationEmailMock.mockResolvedValueOnce({
			status: "failed",
			error: "resend down",
		} as never);

		await expect(
			handler(event({ notificationId: "notification-1" })),
		).rejects.toThrow("resend down");
		expect(prisma.notification.update).toHaveBeenCalledWith({
			where: { id: "notification-1" },
			data: { emailError: "resend down" },
		});
	});

	test("scheduleNotificationEmailOutbox logs processing failures without throwing", async () => {
		rstest.spyOn(console, "warn").mockImplementation(() => {});
		processOutboxBatchMock.mockRejectedValueOnce(new Error("worker down"));
		scheduleNotificationEmailOutbox();
		await new Promise((resolve) => setTimeout(resolve, 0));
		expect(console.warn).toHaveBeenCalled();
	});
});
