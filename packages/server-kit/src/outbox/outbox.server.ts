import {
	type OutboxEvent,
	OutboxStatus,
	type Prisma,
} from "@dam/server-kit/generated/prisma/client";
import { getPrisma } from "../db/prisma.server";
import { OutboxPermanentError } from "./errors.server";

export interface EnqueueOutboxInput {
	type: string;
	aggregateType?: string | null;
	aggregateId?: string | null;
	payload: Prisma.InputJsonValue;
	maxAttempts?: number;
	availableAt?: Date;
}

/** 在业务事务内写入 outbox 事件，与业务写入保持原子性 */
export async function enqueueOutboxEvent(
	tx: Prisma.TransactionClient,
	input: EnqueueOutboxInput,
): Promise<OutboxEvent> {
	return tx.outboxEvent.create({
		data: {
			type: input.type,
			aggregateType: input.aggregateType ?? null,
			aggregateId: input.aggregateId ?? null,
			payload: input.payload,
			maxAttempts: input.maxAttempts ?? 5,
			availableAt: input.availableAt ?? new Date(),
		},
	});
}

export type OutboxEventHandler = (event: OutboxEvent) => Promise<void>;

export interface ProcessOutboxBatchOptions {
	handlers: Record<string, OutboxEventHandler>;
	limit?: number;
	now?: Date;
	/** 超过该时长仍处于 PROCESSING 的事件视为 worker 崩溃，可重新领取 */
	staleLockMs?: number;
}

export interface ProcessOutboxBatchResult {
	picked: number;
	published: number;
	failed: number;
	skipped: number;
}

function errorMessage(error: unknown): string {
	return (error instanceof Error ? error.message : String(error)).slice(0, 500);
}

function retryDelayMs(attempt: number): number {
	return Math.min(60_000 * 2 ** Math.max(attempt - 1, 0), 60 * 60_000);
}

/**
 * 领取并处理一批 outbox 事件：
 * 原子领取（PENDING → PROCESSING）→ 执行 handler → PUBLISHED / 失败退避重试。
 */
export async function processOutboxBatch(
	options: ProcessOutboxBatchOptions,
): Promise<ProcessOutboxBatchResult> {
	const prisma = getPrisma();
	const now = options.now ?? new Date();
	const limit = Math.min(Math.max(options.limit ?? 20, 1), 100);
	const staleBefore = new Date(
		now.getTime() - (options.staleLockMs ?? 5 * 60_000),
	);

	await prisma.outboxEvent.updateMany({
		where: {
			status: OutboxStatus.PROCESSING,
			lockedAt: { lt: staleBefore },
		},
		data: {
			status: OutboxStatus.PENDING,
			lockedAt: null,
			availableAt: now,
		},
	});

	const events = await prisma.outboxEvent.findMany({
		where: {
			status: OutboxStatus.PENDING,
			availableAt: { lte: now },
		},
		orderBy: { createdAt: "asc" },
		take: limit,
	});

	let published = 0;
	let failed = 0;
	let skipped = 0;

	for (const event of events) {
		const claimed = await prisma.outboxEvent.updateMany({
			where: { id: event.id, status: OutboxStatus.PENDING },
			data: {
				status: OutboxStatus.PROCESSING,
				lockedAt: new Date(),
				attempts: { increment: 1 },
			},
		});
		if (claimed.count === 0) {
			skipped += 1;
			continue;
		}

		const attempts = event.attempts + 1;
		const handler = options.handlers[event.type];
		if (!handler) {
			await prisma.outboxEvent.update({
				where: { id: event.id },
				data: {
					status: OutboxStatus.FAILED,
					permanentFailure: true,
					lockedAt: null,
					lastError: `Unknown outbox event type: ${event.type}`,
				},
			});
			failed += 1;
			continue;
		}

		try {
			await handler(event);
			await prisma.outboxEvent.update({
				where: { id: event.id },
				data: {
					status: OutboxStatus.PUBLISHED,
					processedAt: new Date(),
					lockedAt: null,
					lastError: null,
				},
			});
			published += 1;
		} catch (error) {
			const permanent = error instanceof OutboxPermanentError;
			const retryable = !permanent && attempts < event.maxAttempts;
			await prisma.outboxEvent.update({
				where: { id: event.id },
				data: {
					status: retryable ? OutboxStatus.PENDING : OutboxStatus.FAILED,
					lockedAt: null,
					lastError: errorMessage(error),
					...(permanent ? { permanentFailure: true } : {}),
					...(retryable
						? { availableAt: new Date(Date.now() + retryDelayMs(attempts)) }
						: {}),
				},
			});
			failed += 1;
		}
	}

	return { picked: events.length, published, failed, skipped };
}
