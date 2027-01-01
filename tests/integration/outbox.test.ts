import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/notifications/email.server", () => ({
	sendAnnouncementEmail: rstest.fn(),
	sendNotificationEmail: rstest.fn(),
}));

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

rstest.mock("@dam/server-kit/outbox/outbox.server", () => ({
	processOutboxBatch: rstest.fn(),
}));

import {
	sendAnnouncementEmail,
	sendNotificationEmail,
} from "@dam/notifications/email.server";
import {
	ANNOUNCEMENT_EMAIL_OUTBOX,
	NOTIFICATION_EMAIL_OUTBOX,
	processNotificationEmailOutbox,
	scheduleNotificationEmailOutbox,
} from "@dam/notifications/outbox.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	AnnouncementRecipientStatus,
	type OutboxEvent,
} from "@dam/server-kit/generated/prisma/client";
import { processOutboxBatch } from "@dam/server-kit/outbox/outbox.server";

const sendAnnouncementEmailMock = rstest.mocked(sendAnnouncementEmail);
const sendNotificationEmailMock = rstest.mocked(sendNotificationEmail);
const getPrismaMock = rstest.mocked(getPrisma);
const processOutboxBatchMock = rstest.mocked(processOutboxBatch);

interface PrismaMock {
	notification: {
		findUnique: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
	};
	announcementRecipient: {
		findUnique: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
		updateMany: ReturnType<typeof rstest.fn>;
		count: ReturnType<typeof rstest.fn>;
	};
	announcement: {
		findMany: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
	};
	outboxEvent: {
		findMany: ReturnType<typeof rstest.fn>;
		updateMany: ReturnType<typeof rstest.fn>;
		count: ReturnType<typeof rstest.fn>;
	};
}

function createPrismaMock(): PrismaMock {
	return {
		notification: {
			findUnique: rstest.fn(),
			update: rstest.fn(),
		},
		announcementRecipient: {
			findUnique: rstest.fn(),
			update: rstest.fn(),
			updateMany: rstest.fn(),
			count: rstest.fn(),
		},
		announcement: {
			findMany: rstest.fn(),
			update: rstest.fn(),
		},
		outboxEvent: {
			findMany: rstest.fn(),
			updateMany: rstest.fn(),
			count: rstest.fn(),
		},
	};
}

type OutboxHandler = (event: OutboxEvent) => Promise<void>;

async function loadHandlers(): Promise<Record<string, OutboxHandler>> {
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
	return args.handlers;
}

async function loadHandler(): Promise<OutboxHandler> {
	return (await loadHandlers())[NOTIFICATION_EMAIL_OUTBOX];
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
		prisma.announcement.findMany.mockResolvedValue([]);
		prisma.outboxEvent.findMany.mockResolvedValue([]);
		prisma.outboxEvent.updateMany.mockResolvedValue({ count: 1 });
		sendNotificationEmailMock.mockResolvedValue({ status: "sent" } as never);
		sendAnnouncementEmailMock.mockResolvedValue({ status: "sent" } as never);
	});

	test("registers notification.email and announcement.email handlers and forwards limit", async () => {
		const handlers = await loadHandlers();
		expect(typeof handlers[NOTIFICATION_EMAIL_OUTBOX]).toBe("function");
		expect(typeof handlers[ANNOUNCEMENT_EMAIL_OUTBOX]).toBe("function");
		expect(processOutboxBatchMock).toHaveBeenCalledWith({
			limit: 5,
			handlers: {
				[NOTIFICATION_EMAIL_OUTBOX]: handlers[NOTIFICATION_EMAIL_OUTBOX],
				[ANNOUNCEMENT_EMAIL_OUTBOX]: handlers[ANNOUNCEMENT_EMAIL_OUTBOX],
			},
		});
	});

	test("announcement.email handler sends email and marks recipient sent", async () => {
		const handlers = await loadHandlers();
		const handler = handlers[ANNOUNCEMENT_EMAIL_OUTBOX];
		prisma.announcementRecipient.findUnique.mockResolvedValue({
			id: "rec-1",
			announcementId: "ann-1",
			status: AnnouncementRecipientStatus.PENDING,
			channelsSent: ["in_app"],
			notificationId: "notification-1",
			sentAt: null,
			emailError: null,
		});
		prisma.announcementRecipient.update.mockResolvedValue({});
		prisma.announcementRecipient.count
			.mockResolvedValueOnce(1)
			.mockResolvedValueOnce(0)
			.mockResolvedValueOnce(0)
			.mockResolvedValueOnce(0);
		prisma.announcement.update.mockResolvedValue({});
		sendAnnouncementEmailMock.mockResolvedValue({ status: "sent" } as never);

		await handler(
			event({
				announcementId: "ann-1",
				recipientId: "rec-1",
				to: "reader@example.com",
				subject: "Subject",
				kind: "release",
				title: "Title",
				summary: "Summary",
				aiSummary: null,
				bodyText: "Body",
				bodyHtml: "<p>Body</p>",
				link: "/blog",
			}),
		);

		expect(sendAnnouncementEmailMock).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "reader@example.com",
				subject: "Subject",
				kind: "release",
				title: "Title",
				idempotencyKey: "announcement/ann-1/rec-1",
			}),
		);
		expect(prisma.announcementRecipient.update).toHaveBeenCalledWith({
			where: { id: "rec-1" },
			data: expect.objectContaining({
				status: AnnouncementRecipientStatus.SENT,
				channelsSent: ["in_app", "email"],
				error: null,
			}),
		});
		expect(prisma.announcement.update).toHaveBeenCalledWith({
			where: { id: "ann-1" },
			data: expect.objectContaining({ sentCount: 1 }),
		});
	});

	test("announcement.email skips already sent recipients and invalid payloads", async () => {
		const handlers = await loadHandlers();
		const handler = handlers[ANNOUNCEMENT_EMAIL_OUTBOX];
		await expect(handler(event({ announcementId: "" }))).rejects.toThrow(
			"invalid announcement.email outbox payload",
		);

		prisma.announcementRecipient.findUnique.mockResolvedValue({
			id: "rec-1",
			announcementId: "ann-1",
			status: AnnouncementRecipientStatus.SENT,
		});
		await handler(
			event({
				announcementId: "ann-1",
				recipientId: "rec-1",
				to: "reader@example.com",
				subject: "Subject",
				title: "Title",
			}),
		);
		expect(sendAnnouncementEmailMock).not.toHaveBeenCalled();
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

	test("processNotificationEmailOutbox runs maintenance before processing batch", async () => {
		prisma.outboxEvent.findMany.mockResolvedValueOnce([{ id: "evt-1" }]);
		prisma.outboxEvent.updateMany.mockResolvedValueOnce({ count: 1 });
		processOutboxBatchMock.mockResolvedValueOnce({
			picked: 1,
			published: 1,
			failed: 0,
			skipped: 0,
		} as never);

		const result = await processNotificationEmailOutbox({ limit: 5 });
		expect(result).toMatchObject({
			picked: 1,
			published: 1,
			recovered: 1,
			reconciled: 0,
		});
		expect(prisma.outboxEvent.findMany).toHaveBeenCalled();
		expect(processOutboxBatchMock).toHaveBeenCalled();
	});

	test("marks non-retryable email failures as permanent errors", async () => {
		const handlers = await loadHandlers();
		const notificationHandler = handlers[NOTIFICATION_EMAIL_OUTBOX];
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
			error: "Resend 422 validation_error: invalid template",
			retryable: false,
		} as never);
		await expect(
			notificationHandler(event({ notificationId: "notification-1" })),
		).rejects.toMatchObject({ name: "OutboxPermanentError" });

		const announcementHandler = handlers[ANNOUNCEMENT_EMAIL_OUTBOX];
		prisma.announcementRecipient.findUnique.mockResolvedValue({
			id: "rec-1",
			announcementId: "ann-1",
			status: AnnouncementRecipientStatus.PENDING,
			channelsSent: [],
			notificationId: null,
			sentAt: null,
		});
		prisma.announcementRecipient.update.mockResolvedValue({});
		prisma.announcementRecipient.count
			.mockResolvedValueOnce(0)
			.mockResolvedValueOnce(0)
			.mockResolvedValueOnce(1)
			.mockResolvedValueOnce(0);
		prisma.announcement.update.mockResolvedValue({});
		sendAnnouncementEmailMock.mockResolvedValueOnce({
			status: "failed",
			error: "Resend 422 validation_error: invalid template",
			retryable: false,
		} as never);
		await expect(
			announcementHandler(
				event({
					announcementId: "ann-1",
					recipientId: "rec-1",
					to: "reader@example.com",
					subject: "Subject",
					title: "Title",
				}),
			),
		).rejects.toMatchObject({ name: "OutboxPermanentError" });
	});
});
