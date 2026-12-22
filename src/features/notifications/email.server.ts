const RESEND_ENDPOINT = "https://api.resend.com/emails";

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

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
};

const FALLBACK_META: EmailTypeMeta = {
	eyebrow: "站点通知",
	cta: "查看详情",
	badge: "NOTICE",
	accent: "#b76e79",
};

const NOTE_LABEL_PATTERN = /(审核意见|站长备注|申请理由|提交说明)/;

function parseBodyLines(body: string): {
	paragraphs: string[];
	fields: Array<{ label: string; value: string }>;
	notes: Array<{ label: string; value: string }>;
} {
	const paragraphs: string[] = [];
	const fields: Array<{ label: string; value: string }> = [];
	const notes: Array<{ label: string; value: string }> = [];

	for (const rawLine of body.split(/\r?\n/)) {
		const line = rawLine.trim();
		if (!line) continue;
		const match = /^([^：:]{1,16})[：:]\s*(.+)$/.exec(line);
		if (match) {
			const field = { label: match[1].trim(), value: match[2].trim() };
			if (NOTE_LABEL_PATTERN.test(field.label)) notes.push(field);
			else fields.push(field);
		} else {
			paragraphs.push(line);
		}
	}
	return { paragraphs, fields, notes };
}

export interface NotificationEmailInput {
	to: string;
	subject: string;
	title: string;
	body: string;
	link?: string | null;
	/** 通知类型（用于选择事件标签、徽章与按钮文案） */
	type?: string;
}

export interface NotificationEmailRendered {
	html: string;
	text: string;
	subject: string;
}

export function renderNotificationEmail(
	input: NotificationEmailInput,
	siteUrlInput?: string,
): NotificationEmailRendered {
	const siteUrl = (
		siteUrlInput ||
		process.env.VITE_SITE_URL ||
		"https://dam.luhanxin.com"
	).replace(/\/+$/, "");
	const meta = TYPE_META[input.type ?? ""] ?? FALLBACK_META;
	const linkUrl = input.link
		? /^https?:\/\//i.test(input.link)
			? input.link
			: `${siteUrl}${input.link.startsWith("/") ? "" : "/"}${input.link}`
		: null;
	const { paragraphs, fields, notes } = parseBodyLines(input.body);
	const preheader = paragraphs[0] || input.body.slice(0, 120);
	const dateLabel = new Intl.DateTimeFormat("zh-CN", {
		timeZone: "Asia/Shanghai",
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	})
		.format(new Date())
		.replace(/\//g, ".");

	const fonts =
		"-apple-system,BlinkMacSystemFont,'Segoe UI','PingFang SC','Hiragino Sans GB','Microsoft YaHei',sans-serif";
	const serif = "Georgia,'Times New Roman','Songti SC',serif";

	const paragraphHtml = paragraphs
		.map(
			(line) =>
				`<p style="margin:0 0 12px;font-family:${fonts};font-size:14px;line-height:1.85;color:#4a3a37;">${escapeHtml(line)}</p>`,
		)
		.join("");
	const fieldsHtml = fields.length
		? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 0;border-collapse:separate;border-spacing:0 8px;">
			${fields
				.map(
					(field) => `<tr>
						<td style="padding:12px 14px;background-color:#fbf2ee;border:1px solid #f0e0da;border-radius:12px;">
							<div style="margin:0 0 4px;font-family:${fonts};font-size:11px;letter-spacing:0.08em;color:#9a7d77;text-transform:uppercase;">${escapeHtml(field.label)}</div>
							<div style="margin:0;font-family:${fonts};font-size:14px;line-height:1.7;color:#221819;word-break:break-word;">${escapeHtml(field.value)}</div>
						</td>
					</tr>`,
				)
				.join("")}
		</table>`
		: "";
	const notesHtml = notes
		.map(
			(
				note,
			) => `<div style="margin:14px 0 0;padding:12px 16px;background-color:#fdf3f4;border-left:3px solid ${meta.accent};border-radius:0 10px 10px 0;">
				<div style="margin:0 0 4px;font-family:${fonts};font-size:11px;letter-spacing:0.08em;color:${meta.accent};text-transform:uppercase;">${escapeHtml(note.label)}</div>
				<div style="margin:0;font-family:${fonts};font-size:13px;line-height:1.8;color:#3f2f2c;white-space:pre-wrap;word-break:break-word;">${escapeHtml(note.value)}</div>
			</div>`,
		)
		.join("");
	const ctaHtml = linkUrl
		? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0;">
			<tr>
				<td style="border-radius:12px;background-color:#221819;">
					<a href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer" style="display:inline-block;padding:12px 22px;font-family:${fonts};font-size:14px;font-weight:600;line-height:1.2;color:#fffaf7;text-decoration:none;border-radius:12px;">${escapeHtml(meta.cta)} →</a>
				</td>
			</tr>
		</table>
		<p style="margin:14px 0 0;font-family:${fonts};font-size:11px;line-height:1.6;color:#a08b86;word-break:break-all;">如果按钮无法点击，请复制链接到浏览器打开：<br /><a href="${escapeHtml(linkUrl)}" target="_blank" rel="noopener noreferrer" style="color:${meta.accent};text-decoration:underline;">${escapeHtml(linkUrl)}</a></p>`
		: "";

	const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1.0" />
	<meta name="color-scheme" content="light" />
	<title>${escapeHtml(input.subject)}</title>
	<style>
		@media (max-width: 600px) {
			.container { width: 100% !important; }
			.px { padding-left: 20px !important; padding-right: 20px !important; }
		}
	</style>
</head>
<body style="margin:0;padding:0;background-color:#f5ece8;">
	<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;font-size:1px;line-height:1px;">${escapeHtml(preheader)}</div>
	<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f5ece8;">
		<tr>
			<td align="center" style="padding:32px 16px;">
				<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" class="container" style="width:560px;max-width:560px;background-color:#fffaf7;border:1px solid #ead8d2;border-radius:20px;overflow:hidden;">
					<tr>
						<td class="px" style="padding:24px 28px;background-color:#221819;">
							<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
								<tr>
									<td style="vertical-align:middle;">
										<div style="font-family:${serif};font-size:22px;font-weight:700;letter-spacing:0.08em;line-height:1.2;color:#fffaf7;">DAM</div>
										<div style="margin-top:4px;font-family:${fonts};font-size:10px;letter-spacing:0.22em;text-transform:uppercase;color:#d9a6ae;">Personal Dev Hub</div>
									</td>
									<td align="right" style="vertical-align:middle;font-family:${fonts};font-size:11px;letter-spacing:0.06em;color:#bfa6a0;">${escapeHtml(dateLabel)}</td>
								</tr>
							</table>
						</td>
					</tr>
					<tr>
						<td style="height:3px;background-color:${meta.accent};font-size:0;line-height:0;">&nbsp;</td>
					</tr>
					<tr>
						<td class="px" style="padding:28px 28px 26px;">
							<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px;">
								<tr>
									<td style="padding:4px 10px;background-color:#f7e3e7;border-radius:999px;font-family:${fonts};font-size:11px;font-weight:600;letter-spacing:0.08em;color:#9c4f5f;">${escapeHtml(meta.eyebrow)}</td>
									<td style="width:8px;font-size:0;line-height:0;">&nbsp;</td>
									<td style="padding:4px 0;font-family:${fonts};font-size:10px;letter-spacing:0.14em;color:#b19891;">${escapeHtml(meta.badge)}</td>
								</tr>
							</table>
							<h1 style="margin:0 0 16px;font-family:${serif};font-size:24px;font-weight:700;line-height:1.35;color:#221819;">${escapeHtml(input.title)}</h1>
							${paragraphHtml}
							${fieldsHtml}
							${notesHtml}
							${ctaHtml}
						</td>
					</tr>
					<tr>
						<td class="px" style="padding:18px 28px;border-top:1px solid #f0e0da;background-color:#fcf6f3;">
							<p style="margin:0;font-family:${fonts};font-size:11px;line-height:1.7;color:#9a817b;">
								<strong style="color:#6f5a55;">DAM · Personal Dev Hub</strong><br />
								此邮件由站点通知系统自动发送，请勿直接回复。<br />
								<a href="${escapeHtml(siteUrl)}" target="_blank" rel="noopener noreferrer" style="color:${meta.accent};text-decoration:none;">${escapeHtml(siteUrl.replace(/^https?:\/\//, ""))}</a>
							</p>
						</td>
					</tr>
				</table>
			</td>
		</tr>
	</table>
</body>
</html>`;

	const textLines = [
		`[${meta.eyebrow}] ${input.title}`,
		"",
		...paragraphs,
		...fields.map((field) => `${field.label}：${field.value}`),
		...notes.map((note) => `${note.label}：${note.value}`),
		...(linkUrl ? ["", `${meta.cta}：${linkUrl}`] : []),
		"",
		"DAM · Personal Dev Hub",
		"此邮件由站点通知系统自动发送，请勿直接回复。",
	];

	return { html, text: textLines.join("\n"), subject: input.subject };
}

export type NotificationEmailResult =
	| { status: "sent" }
	| { status: "skipped"; reason: string }
	| { status: "failed"; error: string };

function normalizeFrom(from: string): string {
	const trimmed = from.trim();
	if (/<[^>]+>/.test(trimmed)) return trimmed;
	return `DAM <${trimmed}>`;
}

export async function sendNotificationEmail(
	input: NotificationEmailInput,
): Promise<NotificationEmailResult> {
	const apiKey = process.env.RESEND_API_KEY?.trim();
	const rawFrom = process.env.NOTIFICATION_FROM_EMAIL?.trim();
	if (!apiKey || !rawFrom) {
		return { status: "skipped", reason: "email_not_configured" };
	}
	if (!input.to?.trim()) {
		return { status: "skipped", reason: "no_recipient" };
	}

	const from = normalizeFrom(rawFrom);
	const rendered = renderNotificationEmail(input);

	try {
		const response = await fetch(RESEND_ENDPOINT, {
			method: "POST",
			headers: {
				Authorization: `Bearer ${apiKey}`,
				"Content-Type": "application/json",
			},
			body: JSON.stringify({
				from,
				to: [input.to],
				subject: rendered.subject,
				html: rendered.html,
				text: rendered.text,
			}),
			signal: AbortSignal.timeout(8_000),
		});
		if (!response.ok) {
			const detail = await response.text().catch(() => "");
			return {
				status: "failed",
				error: `Resend ${response.status} ${detail.slice(0, 160)}`,
			};
		}
		return { status: "sent" };
	} catch (error) {
		return {
			status: "failed",
			error: error instanceof Error ? error.message : "email failed",
		};
	}
}
