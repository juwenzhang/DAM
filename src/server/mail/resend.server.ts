import { Resend } from "resend";
import type {
	MailMessage,
	MailProvider,
	MailSendResult,
} from "#/server/mail/types";

export interface ResendMailProviderOptions {
	apiKey: string;
	from: string;
}

function normalizeFrom(from: string): string {
	const trimmed = from.trim();
	if (/<[^>]+>/.test(trimmed)) return trimmed;
	return `DAM <${trimmed}>`;
}

/** Resend 邮件 Provider：使用托管模板发送通知邮件 */
export function createResendMailProvider(
	options: ResendMailProviderOptions,
): MailProvider {
	const resend = new Resend(options.apiKey);
	const from = normalizeFrom(options.from);

	return {
		name: "resend",
		async send(message: MailMessage): Promise<MailSendResult> {
			if (!message.to.trim()) {
				return { status: "skipped", reason: "no_recipient" };
			}
			try {
				const requestOptions = {
					signal: AbortSignal.timeout(message.timeoutMs ?? 8_000),
					...(message.idempotencyKey
						? { idempotencyKey: message.idempotencyKey }
						: {}),
				};
				const { data, error } = await resend.emails.send(
					{
						from,
						to: [message.to.trim()],
						subject: message.subject,
						template: {
							id: message.templateId,
							variables: message.variables,
						},
					},
					requestOptions,
				);

				if (error) {
					return {
						status: "failed",
						error: `Resend ${error.statusCode ?? "error"} ${error.name}: ${error.message}`,
					};
				}
				return { status: "sent", id: data?.id };
			} catch (error) {
				return {
					status: "failed",
					error: error instanceof Error ? error.message : "email failed",
				};
			}
		},
	};
}
