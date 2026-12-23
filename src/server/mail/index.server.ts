import { createResendMailProvider } from "#/server/mail/resend.server";
import type {
	MailMessage,
	MailProvider,
	MailSendResult,
} from "#/server/mail/types";

export type {
	MailMessage,
	MailProvider,
	MailSendResult,
} from "#/server/mail/types";

/** 读取当前环境配置的邮件 Provider；缺少凭证时返回 null（业务降级跳过） */
export function getMailProvider(): MailProvider | null {
	const apiKey = process.env.RESEND_API_KEY?.trim();
	const from = process.env.NOTIFICATION_FROM_EMAIL?.trim();
	if (!apiKey || !from) return null;
	return createResendMailProvider({ apiKey, from });
}

export async function sendMail(message: MailMessage): Promise<MailSendResult> {
	const provider = getMailProvider();
	if (!provider) return { status: "skipped", reason: "email_not_configured" };
	return provider.send(message);
}
