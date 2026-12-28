export interface MailMessage {
	to: string;
	subject: string;
	templateId: string;
	variables: Record<string, string>;
	/** Provider 侧幂等键，重试时避免重复发信 */
	idempotencyKey?: string;
	timeoutMs?: number;
}

export type MailSendResult =
	| { status: "sent"; id?: string }
	| { status: "skipped"; reason: string }
	| { status: "failed"; error: string };

/** 邮件 Provider 适配接口：业务只依赖该契约，不直接依赖具体 SDK */
export interface MailProvider {
	name: string;
	send(message: MailMessage): Promise<MailSendResult>;
}
