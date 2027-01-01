import { type Actor, assertOwnerActor } from "@dam/contracts/auth/actor";
import type { McpAuthContext } from "@dam/contracts/mcp/types";
import {
	type AnnouncementAudience,
	type AnnouncementChannel,
	type AnnouncementCreateResult,
	type AnnouncementKind,
	type AnnouncementListResult,
	type AnnouncementPreviewView,
	type AnnouncementRecipientListResult,
	type AnnouncementRecipientView,
	type AnnouncementSource,
	type AnnouncementStatus,
	type AnnouncementTestResult,
	type AnnouncementView,
	announcementAudienceSchema,
	type CreateAnnouncementInput,
	createAnnouncementSchema,
	type UpdateAnnouncementInput,
	updateAnnouncementSchema,
} from "@dam/contracts/notifications/announcement";
import {
	announcementRecipientKey,
	buildAnnouncementNotificationBody,
	buildAnnouncementSubject,
	isAnnouncementEditable,
	isAnnouncementSendable,
	isValidAnnouncementEmail,
	matchesAnnouncementAudience,
	normalizeAnnouncementAudience,
	normalizeAnnouncementChannels,
	normalizeAnnouncementDedupeKey,
	normalizeAnnouncementKind,
	normalizeAnnouncementLink,
	normalizeAnnouncementSource,
	normalizeAnnouncementStatus,
	resolveAnnouncementChannels,
	resolveAnnouncementRecipientChannels,
	stripAnnouncementMarkdown,
} from "@dam/domain/notifications/announcement";
import {
	refreshAnnouncementDispatchState,
	retryFailedAnnouncementEmails,
} from "@dam/notifications/announcement.server";
import { sendAnnouncementEmail } from "@dam/notifications/email.server";
import {
	ANNOUNCEMENT_EMAIL_OUTBOX,
	scheduleNotificationEmailOutbox,
} from "@dam/notifications/outbox.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import type {
	Announcement,
	AnnouncementRecipient,
	Prisma,
} from "@dam/server-kit/generated/prisma/client";
import {
	AnnouncementRecipientStatus,
	NotificationType,
	AnnouncementKind as PrismaAnnouncementKind,
	AnnouncementSource as PrismaAnnouncementSource,
	AnnouncementStatus as PrismaAnnouncementStatus,
	SiteRole,
} from "@dam/server-kit/generated/prisma/client";
import { enqueueOutboxEvent } from "@dam/server-kit/outbox/outbox.server";
import { isOwnerIdentity } from "#/modules/auth/application/auth.service.server";
import { parseMarkdown } from "#/modules/blog/infrastructure/markdown.server";
import { createNotification } from "./notification.service.server";

export class AnnouncementNotFoundError extends Error {
	constructor(message = "通知消息不存在") {
		super(message);
		this.name = "AnnouncementNotFoundError";
	}
}

const KIND_ENUM: Record<AnnouncementKind, PrismaAnnouncementKind> = {
	release: PrismaAnnouncementKind.RELEASE,
	announcement: PrismaAnnouncementKind.ANNOUNCEMENT,
	maintenance: PrismaAnnouncementKind.MAINTENANCE,
};

const SOURCE_ENUM: Record<AnnouncementSource, PrismaAnnouncementSource> = {
	manual: PrismaAnnouncementSource.MANUAL,
	api: PrismaAnnouncementSource.API,
	mcp: PrismaAnnouncementSource.MCP,
	github: PrismaAnnouncementSource.GITHUB,
};

const STATUS_ENUM: Record<AnnouncementStatus, PrismaAnnouncementStatus> = {
	draft: PrismaAnnouncementStatus.DRAFT,
	scheduled: PrismaAnnouncementStatus.SCHEDULED,
	sending: PrismaAnnouncementStatus.SENDING,
	sent: PrismaAnnouncementStatus.SENT,
	failed: PrismaAnnouncementStatus.FAILED,
	cancelled: PrismaAnnouncementStatus.CANCELLED,
};

const DEFAULT_MAX_LIST_LIMIT = 100;

interface ZodIssueLike {
	path: ReadonlyArray<PropertyKey>;
	message: string;
}

function parseInput<T>(
	result:
		| { success: true; data: T }
		| { success: false; error: { issues: ReadonlyArray<ZodIssueLike> } },
): T {
	if (result.success) return result.data;
	const issue = result.error.issues[0];
	const path = issue?.path.map(String).join(".");
	throw new Error(
		`参数不合法${path ? `（${path}）` : ""}：${issue?.message ?? "请检查输入"}`,
	);
}

function actorLogin(actor: Actor): string | null {
	return actor.login || actor.name || null;
}

function parseScheduledAt(value: string | null | undefined): Date | null {
	if (value === null || value === undefined || value.trim() === "") return null;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		throw new Error("scheduledAt 不是合法的时间格式");
	}
	return date;
}

function inferSource(
	actor: Actor,
	input?: AnnouncementSource,
): AnnouncementSource {
	if (input) return normalizeAnnouncementSource(input);
	if (actor.kind === "mcp-token") return "mcp";
	if (actor.kind === "api-key") return "api";
	return "manual";
}

function resolveAnnouncementLinkUrl(link: string | null): string {
	const siteUrl = (
		process.env.VITE_SITE_URL || "https://dam.luhanxin.com"
	).replace(/\/+$/, "");
	if (!link) return siteUrl;
	if (/^https?:\/\//i.test(link)) return link;
	return `${siteUrl}${link.startsWith("/") ? "" : "/"}${link}`;
}

function toAnnouncementView(row: Announcement): AnnouncementView {
	return {
		id: row.id,
		title: row.title,
		summary: row.summary ?? "",
		bodyMarkdown: row.bodyMarkdown,
		link: row.link ?? null,
		kind: normalizeAnnouncementKind(row.kind.toLowerCase()),
		status: normalizeAnnouncementStatus(row.status.toLowerCase()),
		channels: resolveAnnouncementChannels(row.channels),
		audience: normalizeAnnouncementAudience(row.audience),
		source: normalizeAnnouncementSource(row.source.toLowerCase()),
		sourceRef: row.sourceRef ?? null,
		aiSummary: row.aiSummary ?? null,
		dedupeKey: row.dedupeKey ?? null,
		scheduledAt: row.scheduledAt?.toISOString() ?? null,
		sentAt: row.sentAt?.toISOString() ?? null,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		createdByLogin: row.createdByLogin ?? null,
		updatedByLogin: row.updatedByLogin ?? null,
		recipientCount: row.recipientCount,
		sentCount: row.sentCount,
		failedCount: row.failedCount,
		skippedCount: row.skippedCount,
	};
}

function toRecipientView(
	row: AnnouncementRecipient,
): AnnouncementRecipientView {
	return {
		id: row.id,
		announcementId: row.announcementId,
		userId: row.userId ?? null,
		login: row.login ?? null,
		email: row.email ?? null,
		status: (["pending", "sent", "skipped", "failed"] as const).includes(
			row.status.toLowerCase() as "pending",
		)
			? (row.status.toLowerCase() as AnnouncementRecipientView["status"])
			: "pending",
		channelsSent: normalizeAnnouncementChannels(row.channelsSent),
		notificationId: row.notificationId ?? null,
		error: row.error ?? null,
		sentAt: row.sentAt?.toISOString() ?? null,
		createdAt: row.createdAt.toISOString(),
	};
}

interface ResolvedRecipient {
	key: string;
	userId: string | null;
	login: string | null;
	email: string | null;
}

/** 解析收件人范围：基于全部注册用户筛选，emails 范围额外支持站外邮箱 */
async function resolveAudienceRecipients(
	audience: AnnouncementAudience,
): Promise<ResolvedRecipient[]> {
	const prisma = getPrisma();
	const users = await prisma.user.findMany({
		select: { id: true, githubLogin: true, email: true, role: true },
		orderBy: { createdAt: "asc" },
	});
	const recipients = new Map<string, ResolvedRecipient>();
	const matchedEmails = new Set<string>();

	for (const user of users) {
		const isOwner =
			user.role === SiteRole.OWNER ||
			isOwnerIdentity({
				usernames: [user.githubLogin],
				emails: user.email ? [user.email] : [],
			});
		if (
			!matchesAnnouncementAudience(audience, {
				githubLogin: user.githubLogin,
				email: user.email,
				role: user.role,
				isOwner,
			})
		) {
			continue;
		}
		const email = user.email?.trim() || null;
		if (email) matchedEmails.add(email.toLowerCase());
		const base = {
			userId: user.id,
			login: user.githubLogin,
			email,
		};
		const key = announcementRecipientKey(base);
		if (!recipients.has(key)) recipients.set(key, { key, ...base });
	}

	if (audience.type === "emails") {
		for (const rawEmail of audience.emails) {
			const email = rawEmail.trim().toLowerCase();
			if (!isValidAnnouncementEmail(email) || matchedEmails.has(email))
				continue;
			const base = { userId: null, login: null, email };
			const key = announcementRecipientKey(base);
			if (!recipients.has(key)) recipients.set(key, { key, ...base });
		}
	}

	return Array.from(recipients.values());
}

interface AnnouncementContentInput {
	kind: AnnouncementKind;
	title: string;
	summary: string;
	bodyMarkdown: string;
	link: string | null;
	aiSummary: string | null;
}

interface RenderedAnnouncementContent {
	subject: string;
	bodyText: string;
	bodyHtml: string;
	notificationBody: string;
}

async function renderAnnouncementContent(
	input: AnnouncementContentInput,
): Promise<RenderedAnnouncementContent> {
	const parsed = await parseMarkdown(input.bodyMarkdown);
	const bodyText = stripAnnouncementMarkdown(input.bodyMarkdown);
	const notificationBody = buildAnnouncementNotificationBody({
		summary: input.summary,
		aiSummary: input.aiSummary,
		bodyText,
	});
	return {
		subject: buildAnnouncementSubject(input.kind, input.title),
		bodyText,
		bodyHtml: parsed.html,
		notificationBody,
	};
}

function normalizeAudiencePreviewInput(value: unknown): AnnouncementAudience {
	const parsed = announcementAudienceSchema.safeParse(value);
	if (parsed.success) return parsed.data;
	return normalizeAnnouncementAudience(value);
}

export async function previewAnnouncement(
	actor: Actor,
	rawInput: CreateAnnouncementInput | UpdateAnnouncementInput | unknown,
): Promise<AnnouncementPreviewView> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const input =
		rawInput && typeof rawInput === "object"
			? (rawInput as Partial<CreateAnnouncementInput>)
			: {};
	const kind = normalizeAnnouncementKind(input.kind);
	const title = input.title?.trim() || "（未填写标题）";
	const summary = input.summary?.trim() ?? "";
	const aiSummary = input.aiSummary?.trim() || null;
	const bodyMarkdown = input.bodyMarkdown?.trim() ?? "";
	const link = normalizeAnnouncementLink(input.link);
	const channels = resolveAnnouncementChannels(input.channels);
	const audience = input.audience
		? normalizeAudiencePreviewInput(input.audience)
		: normalizeAnnouncementAudience(undefined);

	const content = await renderAnnouncementContent({
		kind,
		title,
		summary,
		bodyMarkdown,
		link,
		aiSummary,
	});
	const recipients = await resolveAudienceRecipients(audience);
	return {
		subject: content.subject,
		title,
		summary,
		aiSummary,
		bodyText: content.bodyText,
		bodyHtml: content.bodyHtml,
		notificationBody: content.notificationBody,
		linkUrl: resolveAnnouncementLinkUrl(link),
		audience,
		audiencePreview: {
			total: recipients.length,
			inAppRecipients: recipients.filter((item) => item.userId).length,
			emailRecipients: recipients.filter((item) => item.email).length,
			sample: recipients.slice(0, 5).map((item) => ({
				login: item.login,
				email: item.email,
			})),
		},
		channels,
	};
}

export async function listAnnouncements(
	actor: Actor,
	options: { status?: string | null; limit?: number } = {},
): Promise<AnnouncementListResult> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const prisma = getPrisma();
	const limit = Math.min(
		Math.max(options.limit ?? 50, 1),
		DEFAULT_MAX_LIST_LIMIT,
	);
	const rawStatus = options.status?.trim();
	const statusFilter =
		rawStatus &&
		(rawStatus === "draft" ||
			rawStatus === "scheduled" ||
			rawStatus === "sending" ||
			rawStatus === "sent" ||
			rawStatus === "failed" ||
			rawStatus === "cancelled")
			? STATUS_ENUM[rawStatus]
			: undefined;
	const where = statusFilter ? { status: statusFilter } : undefined;
	const [rows, total] = await Promise.all([
		prisma.announcement.findMany({
			where,
			orderBy: { createdAt: "desc" },
			take: limit,
		}),
		prisma.announcement.count({ where }),
	]);
	return { items: rows.map(toAnnouncementView), total };
}

export async function getAnnouncementForActor(
	actor: Actor,
	id: string,
): Promise<AnnouncementView | null> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const prisma = getPrisma();
	const row = await prisma.announcement.findUnique({
		where: { id: id.trim() },
	});
	return row ? toAnnouncementView(row) : null;
}

export async function createAnnouncement(
	actor: Actor,
	rawInput: CreateAnnouncementInput | unknown,
): Promise<AnnouncementCreateResult> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const input = parseInput(createAnnouncementSchema.safeParse(rawInput));
	const prisma = getPrisma();
	const dedupeKey = normalizeAnnouncementDedupeKey(input.dedupeKey);
	if (dedupeKey) {
		const existing = await prisma.announcement.findUnique({
			where: { dedupeKey },
		});
		if (existing) {
			return { announcement: toAnnouncementView(existing), deduped: true };
		}
	}

	const kind = normalizeAnnouncementKind(input.kind);
	const channels = resolveAnnouncementChannels(input.channels);
	const audience = input.audience
		? normalizeAudiencePreviewInput(input.audience)
		: normalizeAnnouncementAudience(undefined);
	const scheduledAt = parseScheduledAt(input.scheduledAt);
	const login = actorLogin(actor);
	const created = await prisma.announcement.create({
		data: {
			title: input.title,
			summary: input.summary?.trim() ?? "",
			bodyMarkdown: input.bodyMarkdown,
			link: normalizeAnnouncementLink(input.link),
			kind: KIND_ENUM[kind],
			status: STATUS_ENUM.draft,
			channels: channels as Prisma.InputJsonValue,
			audience: audience as Prisma.InputJsonValue,
			source: SOURCE_ENUM[inferSource(actor, input.source)],
			sourceRef: input.sourceRef?.trim() || null,
			aiSummary: input.aiSummary?.trim() || null,
			dedupeKey,
			scheduledAt,
			createdByLogin: login,
			updatedByLogin: login,
		},
	});

	if (input.mode === "publish") {
		const sent = await sendAnnouncement(actor, created.id, {
			...(scheduledAt ? { scheduledAt: scheduledAt.toISOString() } : {}),
		});
		return { announcement: sent, deduped: false };
	}
	return { announcement: toAnnouncementView(created), deduped: false };
}

export async function updateAnnouncement(
	actor: Actor,
	id: string,
	rawInput: UpdateAnnouncementInput | unknown,
): Promise<AnnouncementView> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const input = parseInput(updateAnnouncementSchema.safeParse(rawInput));
	const prisma = getPrisma();
	const existing = await prisma.announcement.findUnique({
		where: { id: id.trim() },
	});
	if (!existing) throw new AnnouncementNotFoundError();
	const status = normalizeAnnouncementStatus(existing.status.toLowerCase());
	if (!isAnnouncementEditable(status)) {
		throw new Error("当前状态的通知消息不可编辑");
	}

	const nextScheduledAt =
		input.scheduledAt !== undefined
			? parseScheduledAt(input.scheduledAt)
			: existing.scheduledAt;
	const nextStatus =
		status === "scheduled" && !nextScheduledAt ? "draft" : status;
	const nextAudience =
		input.audience !== undefined
			? normalizeAudiencePreviewInput(input.audience)
			: normalizeAnnouncementAudience(existing.audience);

	const updated = await prisma.announcement.update({
		where: { id: existing.id },
		data: {
			...(input.title !== undefined ? { title: input.title } : {}),
			...(input.summary !== undefined ? { summary: input.summary.trim() } : {}),
			...(input.bodyMarkdown !== undefined
				? { bodyMarkdown: input.bodyMarkdown }
				: {}),
			...(input.link !== undefined
				? { link: normalizeAnnouncementLink(input.link) }
				: {}),
			...(input.kind !== undefined
				? { kind: KIND_ENUM[normalizeAnnouncementKind(input.kind)] }
				: {}),
			...(input.channels !== undefined
				? {
						channels: resolveAnnouncementChannels(
							input.channels,
						) as Prisma.InputJsonValue,
					}
				: {}),
			...(input.audience !== undefined
				? { audience: nextAudience as Prisma.InputJsonValue }
				: {}),
			...(input.aiSummary !== undefined
				? { aiSummary: input.aiSummary?.trim() || null }
				: {}),
			...(input.scheduledAt !== undefined
				? { scheduledAt: nextScheduledAt }
				: {}),
			status: STATUS_ENUM[nextStatus],
			updatedByLogin: actorLogin(actor),
		},
	});
	return toAnnouncementView(updated);
}

export async function deleteAnnouncement(
	actor: Actor,
	id: string,
): Promise<boolean> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const prisma = getPrisma();
	const existing = await prisma.announcement.findUnique({
		where: { id: id.trim() },
	});
	if (!existing) return false;
	const status = normalizeAnnouncementStatus(existing.status.toLowerCase());
	if (status === "sending") {
		throw new Error("发送中的通知消息不可删除");
	}
	const deleted = await prisma.announcement.deleteMany({
		where: { id: existing.id },
	});
	return deleted.count > 0;
}

export async function cancelAnnouncement(
	actor: Actor,
	id: string,
): Promise<AnnouncementView> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const prisma = getPrisma();
	const existing = await prisma.announcement.findUnique({
		where: { id: id.trim() },
	});
	if (!existing) throw new AnnouncementNotFoundError();
	const status = normalizeAnnouncementStatus(existing.status.toLowerCase());
	if (status !== "scheduled") {
		throw new Error("仅定时中的通知消息可取消");
	}
	const updated = await prisma.announcement.update({
		where: { id: existing.id },
		data: {
			status: STATUS_ENUM.cancelled,
			updatedByLogin: actorLogin(actor),
		},
	});
	return toAnnouncementView(updated);
}

export async function listAnnouncementRecipients(
	actor: Actor,
	id: string,
	options: { limit?: number } = {},
): Promise<AnnouncementRecipientListResult> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const prisma = getPrisma();
	const announcement = await prisma.announcement.findUnique({
		where: { id: id.trim() },
		select: { id: true },
	});
	if (!announcement) throw new AnnouncementNotFoundError();
	const limit = Math.min(
		Math.max(options.limit ?? 100, 1),
		Math.max(DEFAULT_MAX_LIST_LIMIT * 5, 500),
	);
	const [rows, total] = await Promise.all([
		prisma.announcementRecipient.findMany({
			where: { announcementId: announcement.id },
			orderBy: { createdAt: "asc" },
			take: limit,
		}),
		prisma.announcementRecipient.count({
			where: { announcementId: announcement.id },
		}),
	]);
	return { items: rows.map(toRecipientView), total };
}

async function dispatchAnnouncement(
	announcement: Announcement,
	updatedByLogin: string | null,
): Promise<AnnouncementView> {
	const prisma = getPrisma();
	const id = announcement.id;
	const claimed = await prisma.announcement.updateMany({
		where: {
			id,
			OR: [
				{
					status: {
						in: [
							PrismaAnnouncementStatus.DRAFT,
							PrismaAnnouncementStatus.SCHEDULED,
							PrismaAnnouncementStatus.FAILED,
							PrismaAnnouncementStatus.CANCELLED,
						],
					},
				},
				{
					status: PrismaAnnouncementStatus.SENT,
					failedCount: { gt: 0 },
				},
			],
		},
		data: { status: PrismaAnnouncementStatus.SENDING },
	});
	if (claimed.count === 0) {
		const latest = await prisma.announcement.findUnique({ where: { id } });
		const latestStatus = latest
			? normalizeAnnouncementStatus(latest.status.toLowerCase())
			: "draft";
		if (latestStatus === "sent") {
			throw new Error("通知消息已发送，不能重复发送");
		}
		throw new Error("通知消息正在发送中，请稍后重试");
	}

	const kind = normalizeAnnouncementKind(announcement.kind.toLowerCase());
	const channels = resolveAnnouncementChannels(announcement.channels);
	const audience = normalizeAnnouncementAudience(announcement.audience);
	const recipients = await resolveAudienceRecipients(audience);
	if (recipients.length === 0) {
		await prisma.announcement.update({
			where: { id },
			data: {
				status: PrismaAnnouncementStatus.DRAFT,
				updatedByLogin,
			},
		});
		throw new Error("没有匹配的收件人，请检查收件人范围");
	}

	const content = await renderAnnouncementContent({
		kind,
		title: announcement.title,
		summary: announcement.summary,
		bodyMarkdown: announcement.bodyMarkdown,
		link: announcement.link,
		aiSummary: announcement.aiSummary,
	});

	for (const recipient of recipients) {
		const recipientChannels = resolveAnnouncementRecipientChannels(
			channels,
			recipient,
		);
		await prisma.announcementRecipient.upsert({
			where: {
				announcementId_recipientKey: {
					announcementId: id,
					recipientKey: recipient.key,
				},
			},
			create: {
				announcementId: id,
				recipientKey: recipient.key,
				userId: recipient.userId,
				login: recipient.login,
				email: recipient.email,
				status:
					recipientChannels.length === 0
						? AnnouncementRecipientStatus.SKIPPED
						: AnnouncementRecipientStatus.PENDING,
				channels: recipientChannels as Prisma.InputJsonValue,
				channelsSent: [],
				error:
					recipientChannels.length === 0
						? "skipped: no_delivery_channel"
						: null,
			},
			update: {},
		});
	}

	const rows = await prisma.announcementRecipient.findMany({
		where: { announcementId: id },
		orderBy: { createdAt: "asc" },
	});
	const notificationType =
		kind === "release"
			? NotificationType.RELEASE_UPDATE
			: NotificationType.ANNOUNCEMENT;
	const notificationLink = announcement.link ?? "/";
	let queuedEmail = false;

	for (const row of rows) {
		if (
			row.status === AnnouncementRecipientStatus.SENT ||
			row.status === AnnouncementRecipientStatus.SKIPPED
		) {
			continue;
		}
		const expected = normalizeAnnouncementChannels(row.channels);
		const sentChannels = normalizeAnnouncementChannels(row.channelsSent);
		let notificationId = row.notificationId ?? null;
		try {
			if (expected.includes("in_app") && row.userId && !notificationId) {
				const notification = await createNotification({
					recipientUserId: row.userId,
					type: notificationType,
					title: announcement.title,
					body: content.notificationBody,
					link: notificationLink,
					metadata: { announcementId: id, kind },
					dedupeKey: `announcement:${id}:${row.userId}`,
					deliverEmail: false,
				});
				notificationId = notification?.id ?? null;
				if (!sentChannels.includes("in_app")) sentChannels.push("in_app");
			}

			if (expected.includes("email") && row.email) {
				const emailPayload = {
					announcementId: id,
					recipientId: row.id,
					to: row.email,
					subject: content.subject,
					kind,
					title: announcement.title,
					summary: announcement.summary,
					aiSummary: announcement.aiSummary,
					bodyText: content.bodyText,
					bodyHtml: content.bodyHtml,
					link: announcement.link,
				};
				await prisma.$transaction(async (tx) => {
					await tx.announcementRecipient.update({
						where: { id: row.id },
						data: {
							notificationId,
							channelsSent: sentChannels as Prisma.InputJsonValue,
							status: AnnouncementRecipientStatus.PENDING,
							error: null,
						},
					});
					await enqueueOutboxEvent(tx, {
						type: ANNOUNCEMENT_EMAIL_OUTBOX,
						aggregateType: "announcement",
						aggregateId: id,
						payload: emailPayload,
					});
				});
				queuedEmail = true;
				continue;
			}

			const completed =
				expected.every((channel) => sentChannels.includes(channel)) ||
				sentChannels.length > 0;
			await prisma.announcementRecipient.update({
				where: { id: row.id },
				data: {
					notificationId,
					channelsSent: sentChannels as Prisma.InputJsonValue,
					status: completed
						? AnnouncementRecipientStatus.SENT
						: AnnouncementRecipientStatus.PENDING,
					sentAt: completed ? new Date() : null,
					error: null,
				},
			});
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error);
			await prisma.announcementRecipient
				.update({
					where: { id: row.id },
					data: {
						status: AnnouncementRecipientStatus.FAILED,
						error: message.slice(0, 500),
					},
				})
				.catch(() => {});
		}
	}

	await refreshAnnouncementDispatchState(id);
	const updated = await prisma.announcement.update({
		where: { id },
		data: {
			recipientCount: recipients.length,
			updatedByLogin,
		},
	});
	if (queuedEmail) scheduleNotificationEmailOutbox();
	return toAnnouncementView(updated);
}

export async function sendAnnouncement(
	actor: Actor,
	id: string,
	options: { scheduledAt?: string | null } = {},
): Promise<AnnouncementView> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const prisma = getPrisma();
	const existing = await prisma.announcement.findUnique({
		where: { id: id.trim() },
	});
	if (!existing) throw new AnnouncementNotFoundError();
	const status = normalizeAnnouncementStatus(existing.status.toLowerCase());
	if (!isAnnouncementSendable(status)) {
		throw new Error("通知消息已发送，不能重复发送");
	}
	if (status === "sending") {
		throw new Error("通知消息正在发送中，请稍后重试");
	}

	const scheduledAt =
		options.scheduledAt !== undefined
			? parseScheduledAt(options.scheduledAt)
			: existing.scheduledAt;
	if (scheduledAt && scheduledAt.getTime() > Date.now()) {
		const updated = await prisma.announcement.update({
			where: { id: existing.id },
			data: {
				status: STATUS_ENUM.scheduled,
				scheduledAt,
				updatedByLogin: actorLogin(actor),
			},
		});
		return toAnnouncementView(updated);
	}

	return dispatchAnnouncement(existing, actorLogin(actor));
}

export interface RetryAnnouncementResult {
	announcement: AnnouncementView;
	/** 重新入队的失败邮件事件数 */
	requeued: number;
	/** 是否回退为重新派发未送达收件人（无历史失败事件时） */
	redispatched: boolean;
}

/**
 * 重试发送失败 / 部分失败的公告收件人：
 * 优先重放已有 FAILED 的 announcement.email 事件；若没有可重放事件（例如建事件前就失败），
 * 则重新派发未送达收件人。仅站长可操作。
 */
export async function retryAnnouncementForActor(
	actor: Actor,
	id: string,
): Promise<RetryAnnouncementResult> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const prisma = getPrisma();
	const existing = await prisma.announcement.findUnique({
		where: { id: id.trim() },
	});
	if (!existing) throw new AnnouncementNotFoundError();
	const status = normalizeAnnouncementStatus(existing.status.toLowerCase());
	if (status === "sending") {
		throw new Error("通知消息正在发送中，请稍后重试");
	}
	if (status !== "failed" && !(status === "sent" && existing.failedCount > 0)) {
		throw new Error("当前通知消息没有需要重试的失败收件人");
	}

	const requeued = await retryFailedAnnouncementEmails(existing.id);
	if (requeued > 0) {
		const latest = await prisma.announcement.findUnique({
			where: { id: existing.id },
		});
		return {
			announcement: toAnnouncementView(latest ?? existing),
			requeued,
			redispatched: false,
		};
	}

	const announcement = await dispatchAnnouncement(existing, actorLogin(actor));
	return { announcement, requeued: 0, redispatched: true };
}

/** 定时发送补偿：由 cron / outbox 入口调用，派发已到期的定时公告 */
export async function dispatchDueAnnouncements(
	now = new Date(),
): Promise<{ dispatched: number; failed: number }> {
	const prisma = getPrisma();
	const due = await prisma.announcement.findMany({
		where: {
			status: PrismaAnnouncementStatus.SCHEDULED,
			scheduledAt: { lte: now },
		},
		orderBy: { scheduledAt: "asc" },
		take: 20,
	});
	let dispatched = 0;
	let failed = 0;
	for (const row of due) {
		try {
			await dispatchAnnouncement(
				row,
				row.updatedByLogin ?? row.createdByLogin ?? null,
			);
			dispatched += 1;
		} catch (error) {
			failed += 1;
			console.warn(
				`[announcement] 定时发送失败 ${row.id}:`,
				error instanceof Error ? error.message : error,
			);
		}
	}
	return { dispatched, failed };
}

export async function sendAnnouncementTest(
	actor: Actor,
	id: string,
	options: { email?: string | null } = {},
): Promise<AnnouncementTestResult> {
	assertOwnerActor(actor, "仅站点所有者可管理通知消息");
	const prisma = getPrisma();
	const row = await prisma.announcement.findUnique({
		where: { id: id.trim() },
	});
	if (!row) throw new AnnouncementNotFoundError();
	const to = (options.email?.trim() || actor.email?.trim() || "").trim();
	if (!to) return { status: "failed", to: null, error: "缺少测试收件邮箱" };
	if (!isValidAnnouncementEmail(to)) {
		throw new Error("测试收件邮箱格式不正确");
	}
	const kind = normalizeAnnouncementKind(row.kind.toLowerCase());
	const content = await renderAnnouncementContent({
		kind,
		title: row.title,
		summary: row.summary,
		bodyMarkdown: row.bodyMarkdown,
		link: row.link,
		aiSummary: row.aiSummary,
	});
	const result = await sendAnnouncementEmail({
		to,
		subject: `[测试] ${content.subject}`,
		kind,
		title: row.title,
		summary: row.summary,
		aiSummary: row.aiSummary,
		bodyText: content.bodyText,
		bodyHtml: content.bodyHtml,
		link: row.link,
		idempotencyKey: `announcement-test/${row.id}/${Date.now()}`,
	});
	if (result.status === "sent") {
		return { status: "sent", to, id: result.id };
	}
	if (result.status === "skipped") {
		return { status: "skipped", to, reason: result.reason };
	}
	return { status: "failed", to, error: result.error };
}

/** 把 MCP 鉴权上下文转换为统一 Actor（权限已在 MCP 工具层校验） */
export function announcementActorFromMcp(auth: McpAuthContext): Actor {
	return {
		kind: "mcp-token",
		userId: auth.user.siteUserId ?? undefined,
		login: auth.user.githubLogin,
		email: auth.user.email ?? undefined,
		name: auth.user.name,
		isOwner: true,
		isPrimaryOwner: false,
		permissions: auth.permissions,
		tokenId: auth.tokenId,
	};
}

export const ANNOUNCEMENT_CHANNEL_LABELS: Record<AnnouncementChannel, string> =
	{
		in_app: "站内通知",
		email: "邮件",
	};
