const RESEND_ENDPOINT = "https://api.resend.com/emails";

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

export interface NotificationEmailInput {
	to: string;
	subject: string;
	title: string;
	body: string;
	link?: string | null;
}

export type NotificationEmailResult =
	| { status: "sent" }
	| { status: "skipped"; reason: string }
	| { status: "failed"; error: string };

export async function sendNotificationEmail(
	input: NotificationEmailInput,
): Promise<NotificationEmailResult> {
	const apiKey = process.env.RESEND_API_KEY?.trim();
	const from = process.env.NOTIFICATION_FROM_EMAIL?.trim();
	if (!apiKey || !from) {
		return { status: "skipped", reason: "email_not_configured" };
	}
	if (!input.to?.trim()) {
		return { status: "skipped", reason: "no_recipient" };
	}

	const siteUrl = (
		process.env.VITE_SITE_URL || "https://dam.luhanxin.com"
	).replace(/\/+$/, "");
	const linkUrl = input.link
		? /^https?:\/\//i.test(input.link)
			? input.link
			: `${siteUrl}${input.link.startsWith("/") ? "" : "/"}${input.link}`
		: null;
	const html = `
		<div style="font-family:system-ui,-apple-system,sans-serif;line-height:1.7;color:#221819">
			<h2 style="margin:0 0 12px;font-size:18px">${escapeHtml(input.title)}</h2>
			<p style="margin:0 0 16px;white-space:pre-wrap">${escapeHtml(input.body)}</p>
			${linkUrl ? `<p style="margin:0"><a href="${escapeHtml(linkUrl)}">查看详情</a></p>` : ""}
			<p style="margin:20px 0 0;font-size:12px;color:#777">DAM · Personal Dev Hub</p>
		</div>
	`;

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
				subject: input.subject,
				html,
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
