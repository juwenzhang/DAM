import {
	ANNOUNCEMENT_KIND_META,
	normalizeAnnouncementKind,
} from "@dam/contracts/notifications/announcement";
import type { NotificationEmailResult } from "@dam/contracts/notifications/notification";
import { sendMail } from "@dam/server-kit/mail/index.server";

const DEFAULT_TEMPLATE_ID = "dam-notification";
const DEFAULT_ANNOUNCEMENT_TEMPLATE_ID = "dam-announcement";
const MAX_TEMPLATE_VARIABLE_LENGTH = 2_000;
const MAX_ANNOUNCEMENT_HTML_LENGTH = 60_000;

interface EmailTypeMeta {
	eyebrow: string;
	cta: string;
	badge: string;
	accent: string;
}

const TYPE_META: Record<string, EmailTypeMeta> = {
	POST_SUBMITTED: {
		eyebrow: "文章审核",
		cta: "前往审核文章",
		badge: "REVIEW",
		accent: "#b76e79",
	},
	POST_APPROVED: {
		eyebrow: "文章已发布",
		cta: "查看已发布文章",
		badge: "PUBLISHED",
		accent: "#5f8f7a",
	},
	POST_REJECTED: {
		eyebrow: "文章需修改",
		cta: "前往我的文章",
		badge: "REVISION",
		accent: "#c58b4a",
	},
	PERMISSION_REQUESTED: {
		eyebrow: "权限申请",
		cta: "查看并审批",
		badge: "ACCESS",
		accent: "#7a6fb0",
	},
	PERMISSION_APPROVED: {
		eyebrow: "权限已开通",
		cta: "查看我的权限",
		badge: "GRANTED",
		accent: "#5f8f7a",
	},
	PERMISSION_REJECTED: {
		eyebrow: "权限申请结果",
		cta: "查看我的权限",
		badge: "NOTICE",
		accent: "#c58b4a",
	},
	USER_REGISTERED: {
		eyebrow: "欢迎加入 DAM",
		cta: "打开 DAM",
		badge: "WELCOME",
		accent: "#b76e79",
	},
	USER_ROLE_CHANGED: {
		eyebrow: "站点角色变更",
		cta: "查看我的账号",
		badge: "ROLE",
		accent: "#7a6fb0",
	},
	PERMISSION_UPDATED: {
		eyebrow: "权限已更新",
		cta: "查看我的权限",
		badge: "UPDATED",
		accent: "#7a6fb0",
	},
	POST_COLLABORATOR_INVITED: {
		eyebrow: "协作邀请",
		cta: "进入协作编辑",
		badge: "INVITE",
		accent: "#b76e79",
	},
	ANNOUNCEMENT: {
		eyebrow: "站点公告",
		cta: "打开 DAM",
		badge: "NOTICE",
		accent: "#b76e79",
	},
	RELEASE_UPDATE: {
		eyebrow: "版本上线",
		cta: "查看更新内容",
		badge: "RELEASE",
		accent: "#5f8f7a",
	},
};

const FALLBACK_META: EmailTypeMeta = {
	eyebrow: "站点通知",
	cta: "打开 DAM",
	badge: "NOTICE",
	accent: "#b76e79",
};

export interface NotificationEmailInput {
	to: string;
	subject: string;
	title: string;
	body: string;
	link?: string | null;
	/** 通知类型（用于选择事件标签、徽章与按钮文案） */
	type?: string;
	/** 传给 Resend 的幂等键，重试时避免重复发信 */
	idempotencyKey?: string;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

function escapeTemplateValue(
	value: string,
	maxLength = MAX_TEMPLATE_VARIABLE_LENGTH,
): string {
	const escaped = escapeHtml(value);
	if (escaped.length <= maxLength) return escaped;
	return `${escaped.slice(0, maxLength - 1)}…`;
}

function resolveSiteUrl(siteUrlInput?: string): string {
	return (
		siteUrlInput ||
		process.env.VITE_SITE_URL ||
		"https://dam.luhanxin.com"
	).replace(/\/+$/, "");
}

function resolveLinkUrl(link: string | null | undefined, siteUrl: string) {
	if (!link?.trim()) return siteUrl;
	const trimmed = link.trim();
	if (/^https?:\/\//i.test(trimmed)) return trimmed;
	return `${siteUrl}${trimmed.startsWith("/") ? "" : "/"}${trimmed}`;
}

function resolveSiteDomain(siteUrl: string): string {
	try {
		return new URL(siteUrl).host;
	} catch {
		return siteUrl.replace(/^https?:\/\//, "");
	}
}

function formatDateLabel(): string {
	return new Intl.DateTimeFormat("zh-CN", {
		timeZone: "Asia/Shanghai",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	})
		.format(new Date())
		.replace(/\//g, ".");
}

function buildTemplateVariables(
	input: NotificationEmailInput,
): Record<string, string> {
	const meta = TYPE_META[input.type ?? ""] ?? FALLBACK_META;
	const siteUrl = resolveSiteUrl();
	const linkUrl = resolveLinkUrl(input.link, siteUrl);
	const firstLine =
		input.body
			.split(/\r?\n/)
			.map((line) => line.trim())
			.find(Boolean) || input.title;
	const dateLabel = formatDateLabel();

	return {
		PREHEADER: escapeTemplateValue(firstLine.slice(0, 160)),
		EYEBROW: escapeTemplateValue(meta.eyebrow),
		BADGE: escapeTemplateValue(meta.badge),
		TITLE: escapeTemplateValue(input.title),
		BODY: escapeTemplateValue(input.body),
		CTA: escapeTemplateValue(meta.cta),
		LINK_URL: escapeTemplateValue(linkUrl),
		SITE_URL: escapeTemplateValue(siteUrl),
		SITE_DOMAIN: escapeTemplateValue(resolveSiteDomain(siteUrl)),
		ACCENT: meta.accent,
		DATE: escapeTemplateValue(dateLabel),
	};
}

export async function sendNotificationEmail(
	input: NotificationEmailInput,
): Promise<NotificationEmailResult> {
	if (!input.to?.trim()) {
		return { status: "skipped", reason: "no_recipient" };
	}
	const templateId =
		process.env.RESEND_NOTIFICATION_TEMPLATE_ID?.trim() || DEFAULT_TEMPLATE_ID;

	return sendMail({
		to: input.to,
		subject: input.subject,
		templateId,
		variables: buildTemplateVariables(input),
		idempotencyKey: input.idempotencyKey,
	});
}

export interface AnnouncementEmailInput {
	to: string;
	subject: string;
	kind: string;
	title: string;
	summary?: string | null;
	aiSummary?: string | null;
	/** 纯文本正文（已去除 Markdown 标记） */
	bodyText: string;
	/** 服务端渲染并 sanitize 后的 HTML 正文 */
	bodyHtml: string;
	link?: string | null;
	/** 传给 Resend 的幂等键，重试时避免重复发信 */
	idempotencyKey?: string;
}

function truncateText(value: string, maxLength: number): string {
	return value.length <= maxLength
		? value
		: `${value.slice(0, Math.max(maxLength - 1, 0))}…`;
}

function buildAnnouncementTemplateVariables(
	input: AnnouncementEmailInput,
): Record<string, string> {
	const kind = normalizeAnnouncementKind(input.kind);
	const meta = ANNOUNCEMENT_KIND_META[kind];
	const siteUrl = resolveSiteUrl();
	const linkUrl = resolveLinkUrl(input.link, siteUrl);
	const summary = input.summary?.trim() ?? "";
	const aiSummary = input.aiSummary?.trim() ?? "";
	const preheaderSource =
		summary || aiSummary || input.bodyText.trim() || input.title;
	const bodyHtml = truncateText(input.bodyHtml, MAX_ANNOUNCEMENT_HTML_LENGTH);

	return {
		PREHEADER: escapeTemplateValue(preheaderSource.slice(0, 160)),
		KIND: escapeTemplateValue(kind),
		EYEBROW: escapeTemplateValue(meta.eyebrow),
		BADGE: escapeTemplateValue(meta.badge),
		TITLE: escapeTemplateValue(input.title),
		SUMMARY: escapeTemplateValue(summary),
		AI_SUMMARY: escapeTemplateValue(aiSummary),
		BODY: escapeTemplateValue(input.bodyText, 8_000),
		// 已由服务端 Markdown 管线 sanitize；模板中使用 {{{BODY_HTML}}} 原样插入
		BODY_HTML: bodyHtml,
		CTA: escapeTemplateValue(meta.cta),
		LINK_URL: escapeTemplateValue(linkUrl),
		SITE_URL: escapeTemplateValue(siteUrl),
		SITE_DOMAIN: escapeTemplateValue(resolveSiteDomain(siteUrl)),
		ACCENT: meta.accent,
		DATE: escapeTemplateValue(formatDateLabel()),
	};
}

/** 公告 / 上线通知邮件：使用独立模板（默认 dam-announcement） */
export async function sendAnnouncementEmail(
	input: AnnouncementEmailInput,
): Promise<NotificationEmailResult> {
	if (!input.to?.trim()) {
		return { status: "skipped", reason: "no_recipient" };
	}
	const templateId =
		process.env.RESEND_ANNOUNCEMENT_TEMPLATE_ID?.trim() ||
		DEFAULT_ANNOUNCEMENT_TEMPLATE_ID;

	return sendMail({
		to: input.to,
		subject: input.subject,
		templateId,
		variables: buildAnnouncementTemplateVariables(input),
		idempotencyKey: input.idempotencyKey,
	});
}
