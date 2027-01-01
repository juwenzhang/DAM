import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

rstest.mock("@dam/notifications/outbox.server", () => ({
	ANNOUNCEMENT_EMAIL_OUTBOX: "announcement.email",
	scheduleNotificationEmailOutbox: rstest.fn(),
}));

rstest.mock("@dam/notifications/announcement.server", () => ({
	refreshAnnouncementDispatchState: rstest.fn(),
}));

rstest.mock("@dam/notifications/email.server", () => ({
	sendAnnouncementEmail: rstest.fn(),
}));

rstest.mock("@dam/server-kit/outbox/outbox.server", () => ({
	enqueueOutboxEvent: rstest.fn(),
}));

rstest.mock(
	"#/modules/notifications/application/notification.service.server",
	() => ({
		createNotification: rstest.fn(),
	}),
);

rstest.mock("#/modules/blog/infrastructure/markdown.server", () => ({
	parseMarkdown: rstest.fn(),
}));

rstest.mock("#/modules/auth/application/auth.service.server", () => ({
	isOwnerIdentity: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { refreshAnnouncementDispatchState } from "@dam/notifications/announcement.server";
import { sendAnnouncementEmail } from "@dam/notifications/email.server";
import { scheduleNotificationEmailOutbox } from "@dam/notifications/outbox.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	AnnouncementKind,
	AnnouncementRecipientStatus,
	AnnouncementSource,
	AnnouncementStatus,
	NotificationType,
	SiteRole,
} from "@dam/server-kit/generated/prisma/client";
import { enqueueOutboxEvent } from "@dam/server-kit/outbox/outbox.server";
import { isOwnerIdentity } from "#/modules/auth/application/auth.service.server";
import { parseMarkdown } from "#/modules/blog/infrastructure/markdown.server";
import {
	AnnouncementNotFoundError,
	cancelAnnouncement,
	createAnnouncement,
	deleteAnnouncement,
	getAnnouncementForActor,
	listAnnouncements,
	previewAnnouncement,
	sendAnnouncement,
	sendAnnouncementTest,
	updateAnnouncement,
} from "#/modules/notifications/application/announcement.service.server";
import { createNotification } from "#/modules/notifications/application/notification.service.server";
import {
	emptyActor,
	ownerActor,
	standardViewer,
} from "../helpers/api-v1-route";

const getPrismaMock = rstest.mocked(getPrisma);
const createNotificationMock = rstest.mocked(createNotification);
const refreshDispatchMock = rstest.mocked(refreshAnnouncementDispatchState);
const sendAnnouncementEmailMock = rstest.mocked(sendAnnouncementEmail);
const scheduleOutboxMock = rstest.mocked(scheduleNotificationEmailOutbox);
const enqueueOutboxMock = rstest.mocked(enqueueOutboxEvent);
const parseMarkdownMock = rstest.mocked(parseMarkdown);
const isOwnerIdentityMock = rstest.mocked(isOwnerIdentity);

interface AnnouncementRow {
	id: string;
	title: string;
	summary: string;
	bodyMarkdown: string;
	link: string | null;
	kind: string;
	status: string;
	channels: string[];
	audience: unknown;
	source: string;
	sourceRef: string | null;
	aiSummary: string | null;
	dedupeKey: string | null;
	scheduledAt: Date | null;
	sentAt: Date | null;
	createdByLogin: string | null;
	updatedByLogin: string | null;
	recipientCount: number;
	sentCount: number;
	failedCount: number;
	skippedCount: number;
	createdAt: Date;
	updatedAt: Date;
}

interface RecipientRow {
	id: string;
	announcementId: string;
	recipientKey: string;
	userId: string | null;
	login: string | null;
	email: string | null;
	status: string;
	channels: string[];
	channelsSent: string[];
	notificationId: string | null;
	error: string | null;
	sentAt: Date | null;
	createdAt: Date;
	updatedAt: Date;
}

function makeAnnouncementRow(
	overrides: Partial<AnnouncementRow> = {},
): AnnouncementRow {
	const now = new Date("2027-01-01T00:00:00.000Z");
	return {
		id: "ann-1",
		title: "DAM 更新：通知消息中心上线",
		summary: "新增通知消息中心与上线公告",
		bodyMarkdown: "## 本次更新\n\n- 新增通知消息中心\n- 支持邮件与站内通知",
		link: "/blog",
		kind: AnnouncementKind.RELEASE,
		status: AnnouncementStatus.DRAFT,
		channels: ["in_app", "email"],
		audience: { type: "all" },
		source: AnnouncementSource.MANUAL,
		sourceRef: null,
		aiSummary: null,
		dedupeKey: null,
		scheduledAt: null,
		sentAt: null,
		createdByLogin: "luhanxin",
		updatedByLogin: "luhanxin",
		recipientCount: 0,
		sentCount: 0,
		failedCount: 0,
		skippedCount: 0,
		createdAt: now,
		updatedAt: now,
		...overrides,
	};
}

function createPrismaHarness(initial: AnnouncementRow[] = []) {
	const announcements = new Map<string, AnnouncementRow>();
	for (const row of initial) announcements.set(row.id, { ...row });
	const recipients: RecipientRow[] = [];
	let seq = 0;
	const nextId = (prefix: string) => `${prefix}-${++seq}`;

	const prisma = {
		user: { findMany: rstest.fn().mockResolvedValue([]) },
		announcement: {
			findUnique: rstest.fn(
				async (args: { where: { id?: string; dedupeKey?: string } }) => {
					if (args.where.id) {
						const row = announcements.get(args.where.id);
						return row ? { ...row } : null;
					}
					if (args.where.dedupeKey) {
						for (const row of announcements.values()) {
							if (row.dedupeKey === args.where.dedupeKey) return { ...row };
						}
					}
					return null;
				},
			),
			findMany: rstest.fn(async () => Array.from(announcements.values())),
			count: rstest.fn(async () => announcements.size),
			create: rstest.fn(async (args: { data: Partial<AnnouncementRow> }) => {
				const now = new Date("2027-01-01T00:00:00.000Z");
				const row: AnnouncementRow = {
					...makeAnnouncementRow(),
					...args.data,
					id: args.data.id ?? "ann-1",
					createdAt: now,
					updatedAt: now,
				};
				announcements.set(row.id, row);
				return { ...row };
			}),
			update: rstest.fn(
				async (args: {
					where: { id: string };
					data: Partial<AnnouncementRow>;
				}) => {
					const existing = announcements.get(args.where.id);
					if (!existing) throw new Error("announcement not found");
					const row = {
						...existing,
						...args.data,
						updatedAt: new Date("2027-01-01T00:01:00.000Z"),
					};
					announcements.set(row.id, row);
					return { ...row };
				},
			),
			updateMany: rstest.fn(
				async (args: {
					where: { id: string; status?: { in: string[] } };
					data: Partial<AnnouncementRow>;
				}) => {
					const existing = announcements.get(args.where.id);
					if (!existing) return { count: 0 };
					const allowed = args.where.status?.in;
					if (allowed && !allowed.includes(existing.status)) {
						return { count: 0 };
					}
					announcements.set(existing.id, { ...existing, ...args.data });
					return { count: 1 };
				},
			),
			deleteMany: rstest.fn(async (args: { where: { id: string } }) => ({
				count: announcements.delete(args.where.id) ? 1 : 0,
			})),
		},
		announcementRecipient: {
			upsert: rstest.fn(
				async (args: {
					where: {
						announcementId_recipientKey: {
							announcementId: string;
							recipientKey: string;
						};
					};
					create: Partial<RecipientRow>;
				}) => {
					const key = args.where.announcementId_recipientKey;
					const existing = recipients.find(
						(item) =>
							item.announcementId === key.announcementId &&
							item.recipientKey === key.recipientKey,
					);
					if (existing) return { ...existing };
					const now = new Date("2027-01-01T00:00:00.000Z");
					const row: RecipientRow = {
						id: nextId("rec"),
						announcementId: key.announcementId,
						recipientKey: key.recipientKey,
						userId: null,
						login: null,
						email: null,
						status: "pending",
						channels: [],
						channelsSent: [],
						notificationId: null,
						error: null,
						sentAt: null,
						createdAt: now,
						updatedAt: now,
						...args.create,
					};
					recipients.push(row);
					return { ...row };
				},
			),
			findMany: rstest.fn(async (args: { where: { announcementId: string } }) =>
				recipients
					.filter((item) => item.announcementId === args.where.announcementId)
					.map((item) => ({ ...item })),
			),
			update: rstest.fn(
				async (args: {
					where: { id: string };
					data: Partial<RecipientRow>;
				}) => {
					const row = recipients.find((item) => item.id === args.where.id);
					if (!row) throw new Error("recipient not found");
					Object.assign(row, args.data);
					return { ...row };
				},
			),
			count: rstest.fn(async () => recipients.length),
		},
		$transaction: rstest.fn(async (arg: unknown) =>
			typeof arg === "function"
				? (arg as (tx: unknown) => Promise<unknown>)(prisma)
				: Promise.all(arg as unknown[]),
		),
	};

	return { prisma, announcements, recipients };
}

describe("announcement.service", () => {
	beforeEach(() => {
		isOwnerIdentityMock.mockReturnValue(false);
		parseMarkdownMock.mockResolvedValue({
			frontmatter: {},
			html: "<p>本次更新</p>",
			toc: [],
		});
		createNotificationMock.mockImplementation(
			async () =>
				({
					id: nextNotificationId(),
				}) as never,
		);
		refreshDispatchMock.mockResolvedValue({
			sent: 1,
			skipped: 0,
			failed: 0,
			pending: 0,
			status: AnnouncementStatus.SENT,
		} as never);
		sendAnnouncementEmailMock.mockResolvedValue({
			status: "sent",
			id: "email-1",
		});
	});

	test("仅站长可管理通知消息", async () => {
		const { prisma } = createPrismaHarness();
		getPrismaMock.mockReturnValue(prisma as never);

		await expect(
			createAnnouncement(standardViewer, {
				title: "x",
				bodyMarkdown: "y",
			}),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(listAnnouncements(emptyActor())).rejects.toBeInstanceOf(
			ActorForbiddenError,
		);
		await expect(
			previewAnnouncement(standardViewer, { title: "x", bodyMarkdown: "y" }),
		).rejects.toBeInstanceOf(ActorForbiddenError);
	});

	test("创建草稿：规范化默认值并支持 dedupeKey 去重", async () => {
		const { prisma, announcements } = createPrismaHarness();
		getPrismaMock.mockReturnValue(prisma as never);

		const result = await createAnnouncement(ownerActor, {
			title: "  站点公告  ",
			bodyMarkdown: "## 内容",
			link: "javascript:alert(1)",
			dedupeKey: "release:abc",
		});
		expect(result.deduped).toBe(false);
		expect(result.announcement).toMatchObject({
			title: "站点公告",
			status: "draft",
			kind: "announcement",
			channels: ["in_app", "email"],
			audience: { type: "all" },
			link: null,
			source: "manual",
			createdByLogin: "luhanxin",
		});
		expect(announcements.size).toBe(1);

		const deduped = await createAnnouncement(ownerActor, {
			title: "不同标题",
			bodyMarkdown: "## 内容",
			dedupeKey: "release:abc",
		});
		expect(deduped.deduped).toBe(true);
		expect(deduped.announcement.title).toBe("站点公告");
		expect(announcements.size).toBe(1);
	});

	test("创建时指定 source / audience / channels / mode=draft", async () => {
		const { prisma } = createPrismaHarness();
		getPrismaMock.mockReturnValue(prisma as never);

		const result = await createAnnouncement(ownerActor, {
			title: "GitHub 上线通知",
			bodyMarkdown: "## 更新",
			kind: "release",
			channels: ["email"],
			audience: { type: "emails", emails: ["Owner@Example.com"] },
			source: "github",
			sourceRef: "abc123",
			aiSummary: "AI 审查摘要",
		});
		expect(result.announcement).toMatchObject({
			kind: "release",
			channels: ["email"],
			audience: { type: "emails", emails: ["owner@example.com"] },
			source: "github",
			sourceRef: "abc123",
			aiSummary: "AI 审查摘要",
		});
	});

	test("预览：渲染 HTML、主题与预计收件人（含站外邮箱）", async () => {
		const { prisma } = createPrismaHarness();
		prisma.user.findMany.mockResolvedValue([
			{
				id: "u1",
				githubLogin: "luhanxin",
				email: "owner@example.com",
				role: SiteRole.OWNER,
			},
			{
				id: "u2",
				githubLogin: "alice",
				email: null,
				role: SiteRole.USER,
			},
		]);
		getPrismaMock.mockReturnValue(prisma as never);

		const preview = await previewAnnouncement(ownerActor, {
			title: "维护窗口",
			summary: "今晚维护",
			bodyMarkdown: "## 维护\n\n- 22:00 开始",
			kind: "maintenance",
			audience: {
				type: "emails",
				emails: ["owner@example.com", "ext@example.com"],
			},
		});
		expect(preview.subject).toBe("[维护通知] 维护窗口");
		expect(preview.bodyHtml).toBe("<p>本次更新</p>");
		expect(preview.linkUrl).toContain("https://");
		expect(preview.audiencePreview).toMatchObject({
			total: 2,
			inAppRecipients: 1,
			emailRecipients: 2,
		});
		expect(preview.audiencePreview.sample).toHaveLength(2);
	});

	test("更新：仅可编辑状态可改，清空定时时间回到草稿", async () => {
		const { prisma, announcements } = createPrismaHarness([
			makeAnnouncementRow({
				status: AnnouncementStatus.SCHEDULED,
				scheduledAt: new Date("2027-02-01T00:00:00.000Z"),
			}),
		]);
		getPrismaMock.mockReturnValue(prisma as never);

		const updated = await updateAnnouncement(ownerActor, "ann-1", {
			title: "新标题",
			scheduledAt: null,
		});
		expect(updated.title).toBe("新标题");
		expect(updated.status).toBe("draft");
		expect(updated.scheduledAt).toBeNull();

		const current = announcements.get("ann-1");
		if (current) {
			announcements.set("ann-1", {
				...current,
				status: AnnouncementStatus.SENT,
			});
		}
		await expect(
			updateAnnouncement(ownerActor, "ann-1", { title: "不能改" }),
		).rejects.toThrow("不可编辑");
	});

	test("发送：按通道写入站内通知与 announcement.email Outbox", async () => {
		const { prisma, recipients } = createPrismaHarness([makeAnnouncementRow()]);
		prisma.user.findMany.mockResolvedValue([
			{
				id: "u1",
				githubLogin: "luhanxin",
				email: "owner@example.com",
				role: SiteRole.OWNER,
			},
			{
				id: "u2",
				githubLogin: "alice",
				email: null,
				role: SiteRole.USER,
			},
		]);
		getPrismaMock.mockReturnValue(prisma as never);

		const result = await sendAnnouncement(ownerActor, "ann-1");
		expect(result.status).toBe("sending");
		expect(result.recipientCount).toBe(2);
		expect(recipients).toHaveLength(2);

		const withEmail = recipients.find((item) => item.userId === "u1");
		const withoutEmail = recipients.find((item) => item.userId === "u2");
		expect(withEmail?.status).toBe(AnnouncementRecipientStatus.PENDING);
		expect(withEmail?.notificationId).toBeTruthy();
		expect(withEmail?.channelsSent).toEqual(["in_app"]);
		expect(withoutEmail?.status).toBe(AnnouncementRecipientStatus.SENT);

		expect(createNotificationMock).toHaveBeenCalledTimes(2);
		expect(createNotificationMock).toHaveBeenCalledWith(
			expect.objectContaining({
				recipientUserId: "u1",
				type: NotificationType.RELEASE_UPDATE,
				title: "DAM 更新：通知消息中心上线",
				link: "/blog",
				deliverEmail: false,
				dedupeKey: "announcement:ann-1:u1",
			}),
		);

		expect(enqueueOutboxMock).toHaveBeenCalledTimes(1);
		const [tx, event] = enqueueOutboxMock.mock.calls[0] as unknown as [
			unknown,
			{ type: string; payload: Record<string, unknown> },
		];
		expect(tx).toBe(prisma);
		expect(event.type).toBe("announcement.email");
		expect(event.payload).toMatchObject({
			announcementId: "ann-1",
			recipientId: withEmail?.id,
			to: "owner@example.com",
			subject: "[上线通知] DAM 更新：通知消息中心上线",
			bodyHtml: "<p>本次更新</p>",
		});
		expect(scheduleOutboxMock).toHaveBeenCalled();
		expect(refreshDispatchMock).toHaveBeenCalledWith("ann-1");
	});

	test("发送：定时时间在未来时仅标记 scheduled", async () => {
		const { prisma } = createPrismaHarness([makeAnnouncementRow()]);
		getPrismaMock.mockReturnValue(prisma as never);

		const result = await sendAnnouncement(ownerActor, "ann-1", {
			scheduledAt: "2999-01-01T00:00:00.000Z",
		});
		expect(result.status).toBe("scheduled");
		expect(result.scheduledAt).toBe("2999-01-01T00:00:00.000Z");
		expect(prisma.user.findMany).not.toHaveBeenCalled();
	});

	test("发送：已发送不可重复发送，没有收件人时回退草稿", async () => {
		const sent = createPrismaHarness([
			makeAnnouncementRow({ status: AnnouncementStatus.SENT }),
		]);
		getPrismaMock.mockReturnValue(sent.prisma as never);
		await expect(sendAnnouncement(ownerActor, "ann-1")).rejects.toThrow(
			"已发送",
		);

		const emptyAudience = createPrismaHarness([makeAnnouncementRow()]);
		emptyAudience.prisma.user.findMany.mockResolvedValue([]);
		getPrismaMock.mockReturnValue(emptyAudience.prisma as never);
		await expect(sendAnnouncement(ownerActor, "ann-1")).rejects.toThrow(
			"没有匹配的收件人",
		);
		expect(emptyAudience.announcements.get("ann-1")?.status).toBe(
			AnnouncementStatus.DRAFT,
		);
	});

	test("取消定时与删除", async () => {
		const { prisma } = createPrismaHarness([
			makeAnnouncementRow({
				status: AnnouncementStatus.SCHEDULED,
				scheduledAt: new Date("2027-02-01T00:00:00.000Z"),
			}),
		]);
		getPrismaMock.mockReturnValue(prisma as never);

		const cancelled = await cancelAnnouncement(ownerActor, "ann-1");
		expect(cancelled.status).toBe("cancelled");
		await expect(cancelAnnouncement(ownerActor, "ann-1")).rejects.toThrow(
			"仅定时中的通知消息可取消",
		);

		const deleted = await deleteAnnouncement(ownerActor, "ann-1");
		expect(deleted).toBe(true);
		expect(await getAnnouncementForActor(ownerActor, "ann-1")).toBeNull();
		expect(await deleteAnnouncement(ownerActor, "ann-1")).toBe(false);

		await expect(
			updateAnnouncement(ownerActor, "missing", { title: "x" }),
		).rejects.toBeInstanceOf(AnnouncementNotFoundError);
	});

	test("测试发送：使用当前站长邮箱或显式邮箱", async () => {
		const { prisma } = createPrismaHarness([makeAnnouncementRow()]);
		getPrismaMock.mockReturnValue(prisma as never);

		const result = await sendAnnouncementTest(ownerActor, "ann-1", {
			email: "test@example.com",
		});
		expect(result).toMatchObject({
			status: "sent",
			to: "test@example.com",
			id: "email-1",
		});
		expect(sendAnnouncementEmailMock).toHaveBeenCalledWith(
			expect.objectContaining({
				to: "test@example.com",
				subject: "[测试] [上线通知] DAM 更新：通知消息中心上线",
				kind: "release",
			}),
		);
	});

	test("列表与详情返回规范化视图", async () => {
		const { prisma } = createPrismaHarness([makeAnnouncementRow()]);
		getPrismaMock.mockReturnValue(prisma as never);

		const list = await listAnnouncements(ownerActor, { status: "draft" });
		expect(list.total).toBe(1);
		expect(list.items[0]).toMatchObject({
			id: "ann-1",
			kind: "release",
			status: "draft",
			channels: ["in_app", "email"],
			audience: { type: "all" },
		});
		const detail = await getAnnouncementForActor(ownerActor, "ann-1");
		expect(detail?.title).toBe("DAM 更新：通知消息中心上线");
	});
});

let notificationSeq = 0;
function nextNotificationId(): string {
	notificationSeq += 1;
	return `notification-${notificationSeq}`;
}
