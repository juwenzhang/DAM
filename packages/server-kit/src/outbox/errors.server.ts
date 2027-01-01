/**
 * 永久性 Outbox 处理失败：payload 非法或不可重试的 4xx 等。
 * processOutboxBatch 会直接标记 FAILED + permanentFailure，不进入自动补发，仅可人工重试。
 */
export class OutboxPermanentError extends Error {
	constructor(message = "Permanent outbox failure") {
		super(message);
		this.name = "OutboxPermanentError";
	}
}
