/**
 * 通知消息 / 公告的纯领域规则（无 IO 依赖，前后端与包内共用）。
 *
 * - 公告可由站点管理、REST API、MCP 或 GitHub Actions 创建；
 * - 发送时复用站内 Notification 与邮件 Outbox，支持站内通知 + 邮件双通道；
 * - 收件人范围支持全部注册用户、站长、指定 GitHub 登录名或指定邮箱。
 */

export const ANNOUNCEMENT_KINDS = [
	"release",
	"announcement",
	"maintenance",
] as const;
export type AnnouncementKind = (typeof ANNOUNCEMENT_KINDS)[number];

export const ANNOUNCEMENT_STATUSES = [
	"draft",
	"scheduled",
	"sending",
	"sent",
	"failed",
	"cancelled",
] as const;
export type AnnouncementStatus = (typeof ANNOUNCEMENT_STATUSES)[number];

export const ANNOUNCEMENT_CHANNELS = ["in_app", "email"] as const;
export type AnnouncementChannel = (typeof ANNOUNCEMENT_CHANNELS)[number];

export const ANNOUNCEMENT_SOURCES = ["manual", "api", "mcp", "github"] as const;
export type AnnouncementSource = (typeof ANNOUNCEMENT_SOURCES)[number];

export const ANNOUNCEMENT_RECIPIENT_STATUSES = [
	"pending",
	"sent",
	"skipped",
	"failed",
] as const;
export type AnnouncementRecipientStatus =
	(typeof ANNOUNCEMENT_RECIPIENT_STATUSES)[number];

export type AnnouncementAudience =
	| { type: "all" }
	| { type: "owners" }
	| { type: "logins"; logins: string[] }
	| { type: "emails"; emails: string[] };

export interface AnnouncementKindMeta {
	eyebrow: string;
	badge: string;
	subjectPrefix: string;
	cta: string;
	accent: string;
}

export const ANNOUNCEMENT_KIND_META: Record<
	AnnouncementKind,
	AnnouncementKindMeta
> = {
	release: {
		eyebrow: "版本上线",
		badge: "RELEASE",
		subjectPrefix: "[上线通知]",
		cta: "查看更新内容",
		accent: "#5f8f7a",
	},
	announcement: {
		eyebrow: "站点公告",
		badge: "NOTICE",
		subjectPrefix: "[站点公告]",
		cta: "打开 DAM",
		accent: "#b76e79",
	},
	maintenance: {
		eyebrow: "维护通知",
		badge: "MAINTENANCE",
		subjectPrefix: "[维护通知]",
		cta: "查看详情",
		accent: "#c58b4a",
	},
};

export const DEFAULT_ANNOUNCEMENT_CHANNELS: readonly AnnouncementChannel[] = [
	"in_app",
	"email",
];

export const DEFAULT_ANNOUNCEMENT_AUDIENCE: AnnouncementAudience = {
	type: "all",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function isValidAnnouncementEmail(value: string): boolean {
	return EMAIL_PATTERN.test(value.trim());
}

function uniqueStrings(values: readonly string[]): string[] {
	const seen = new Set<string>();
	const result: string[] = [];
	for (const value of values) {
		const trimmed = value.trim();
		if (!trimmed || seen.has(trimmed)) continue;
		seen.add(trimmed);
		result.push(trimmed);
	}
	return result;
}

export function normalizeAnnouncementKind(value: unknown): AnnouncementKind {
	return typeof value === "string" &&
		(ANNOUNCEMENT_KINDS as readonly string[]).includes(value)
		? (value as AnnouncementKind)
		: "announcement";
}

export function normalizeAnnouncementSource(
	value: unknown,
): AnnouncementSource {
	return typeof value === "string" &&
		(ANNOUNCEMENT_SOURCES as readonly string[]).includes(value)
		? (value as AnnouncementSource)
		: "manual";
}

export function normalizeAnnouncementStatus(
	value: unknown,
): AnnouncementStatus {
	return typeof value === "string" &&
		(ANNOUNCEMENT_STATUSES as readonly string[]).includes(value)
		? (value as AnnouncementStatus)
		: "draft";
}

export function normalizeAnnouncementChannels(
	value: unknown,
): AnnouncementChannel[] {
	if (!Array.isArray(value)) return [];
	const selected = new Set<AnnouncementChannel>();
	for (const item of value) {
		if (
			typeof item === "string" &&
			(ANNOUNCEMENT_CHANNELS as readonly string[]).includes(item)
		) {
			selected.add(item as AnnouncementChannel);
		}
	}
	return ANNOUNCEMENT_CHANNELS.filter((channel) => selected.has(channel));
}

/** 空通道回退到默认（站内通知 + 邮件） */
export function resolveAnnouncementChannels(
	value: unknown,
): AnnouncementChannel[] {
	const normalized = normalizeAnnouncementChannels(value);
	return normalized.length > 0
		? normalized
		: [...DEFAULT_ANNOUNCEMENT_CHANNELS];
}

/**
 * 规范化收件人范围；logins / emails 类别解析后为空时回退到站长，
 * 避免脏数据误发全部注册用户。
 */
export function normalizeAnnouncementAudience(
	value: unknown,
): AnnouncementAudience {
	if (!value || typeof value !== "object") {
		return { ...DEFAULT_ANNOUNCEMENT_AUDIENCE };
	}
	const raw = value as {
		type?: unknown;
		logins?: unknown;
		emails?: unknown;
	};
	if (raw.type === "owners") return { type: "owners" };
	if (raw.type === "logins") {
		const logins = uniqueStrings(
			Array.isArray(raw.logins)
				? raw.logins
						.filter((item): item is string => typeof item === "string")
						.map((item) => item.replace(/^@/, "").toLowerCase())
				: [],
		);
		return logins.length > 0 ? { type: "logins", logins } : { type: "owners" };
	}
	if (raw.type === "emails") {
		const emails = uniqueStrings(
			Array.isArray(raw.emails)
				? raw.emails
						.filter((item): item is string => typeof item === "string")
						.map((item) => item.toLowerCase())
						.filter(isValidAnnouncementEmail)
				: [],
		);
		return emails.length > 0 ? { type: "emails", emails } : { type: "owners" };
	}
	return { ...DEFAULT_ANNOUNCEMENT_AUDIENCE };
}

/** 公告跳转链接：仅接受站内路径或 http(s) 地址，其余返回 null */
export function normalizeAnnouncementLink(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	if (/^https?:\/\//i.test(trimmed)) return trimmed.slice(0, 500);
	if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
		return trimmed.slice(0, 500);
	}
	return null;
}

export function normalizeAnnouncementDedupeKey(value: unknown): string | null {
	if (typeof value !== "string") return null;
	const trimmed = value.trim();
	if (!trimmed) return null;
	return trimmed.slice(0, 200);
}

/** 粗略去除 Markdown 标记，得到适合站内通知与纯文本邮件的正文 */
export function stripAnnouncementMarkdown(markdown: string): string {
	return markdown
		.replace(/```[^\n]*\n?([\s\S]*?)```/g, "$1")
		.replace(/`([^`]+)`/g, "$1")
		.replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
		.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
		.replace(/^#{1,6}\s+/gm, "")
		.replace(/^\s*>\s?/gm, "")
		.replace(/^\s*[-*+]\s+/gm, "· ")
		.replace(/^\s*\d+\.\s+/gm, "")
		.replace(/\*\*([^*]+)\*\*/g, "$1")
		.replace(/__([^_]+)__/g, "$1")
		.replace(/\*([^*\n]+)\*/g, "$1")
		.replace(/~~([^~]+)~~/g, "$1")
		.replace(/\r\n/g, "\n")
		.replace(/[ \t]+\n/g, "\n")
		.replace(/\n{3,}/g, "\n\n")
		.trim();
}

const MAX_NOTIFICATION_BODY_LENGTH = 2_000;

/** 构造站内通知正文：摘要 + AI 摘要（预留）+ 正文纯文本 */
export function buildAnnouncementNotificationBody(input: {
	summary?: string | null;
	aiSummary?: string | null;
	bodyText: string;
}): string {
	const parts: string[] = [];
	const summary = input.summary?.trim();
	if (summary) parts.push(summary);
	const aiSummary = input.aiSummary?.trim();
	if (aiSummary) parts.push(`AI 摘要：${aiSummary}`);
	const bodyText = input.bodyText.trim();
	if (bodyText) parts.push(bodyText);
	const text = parts.join("\n\n").trim();
	if (text.length <= MAX_NOTIFICATION_BODY_LENGTH) return text;
	return `${text.slice(0, MAX_NOTIFICATION_BODY_LENGTH - 1)}…`;
}

/** 邮件主题：按类型加前缀，过长时截断 */
export function buildAnnouncementSubject(
	kind: AnnouncementKind,
	title: string,
): string {
	const meta = ANNOUNCEMENT_KIND_META[kind];
	const trimmed = title.trim();
	if (!trimmed) return meta.subjectPrefix;
	const subject = trimmed.startsWith(meta.subjectPrefix)
		? trimmed
		: `${meta.subjectPrefix} ${trimmed}`;
	return subject.length > 120 ? `${subject.slice(0, 119)}…` : subject;
}

export interface AnnouncementAudienceTarget {
	githubLogin?: string | null;
	email?: string | null;
	role?: string | null;
	isOwner?: boolean;
}

/** 判断某个用户是否命中收件人范围 */
export function matchesAnnouncementAudience(
	audience: AnnouncementAudience,
	target: AnnouncementAudienceTarget,
): boolean {
	switch (audience.type) {
		case "all":
			return true;
		case "owners":
			return Boolean(
				target.isOwner || target.role === "owner" || target.role === "OWNER",
			);
		case "logins": {
			const login = (target.githubLogin ?? "").trim().toLowerCase();
			return Boolean(login) && audience.logins.includes(login);
		}
		case "emails": {
			const email = (target.email ?? "").trim().toLowerCase();
			return Boolean(email) && audience.emails.includes(email);
		}
	}
}

/** 收件人唯一键：优先站点用户 ID，其次邮箱 */
export function announcementRecipientKey(recipient: {
	userId?: string | null;
	email?: string | null;
}): string {
	if (recipient.userId) return `user:${recipient.userId}`;
	return `email:${(recipient.email ?? "").trim().toLowerCase()}`;
}

/** 根据通道与收件人能力，得到实际可投递的通道 */
export function resolveAnnouncementRecipientChannels(
	channels: readonly AnnouncementChannel[],
	recipient: { userId?: string | null; email?: string | null },
): AnnouncementChannel[] {
	const result: AnnouncementChannel[] = [];
	if (channels.includes("in_app") && recipient.userId) result.push("in_app");
	if (channels.includes("email") && recipient.email?.trim()) {
		result.push("email");
	}
	return result;
}

export function isAnnouncementEditable(status: AnnouncementStatus): boolean {
	return status === "draft" || status === "scheduled" || status === "failed";
}

export function isAnnouncementSendable(status: AnnouncementStatus): boolean {
	return status !== "sent";
}

export interface AnnouncementDispatchCounts {
	sent: number;
	skipped: number;
	failed: number;
	pending: number;
}

/** 发送批次全部处理完后的公告状态 */
export function announcementStatusAfterDispatch(
	counts: AnnouncementDispatchCounts,
): AnnouncementStatus {
	if (counts.pending > 0) return "sending";
	if (counts.sent + counts.skipped > 0) return "sent";
	if (counts.failed > 0) return "failed";
	return "sent";
}
