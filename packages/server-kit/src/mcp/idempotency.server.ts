import { createHash } from "node:crypto";
import type { Prisma } from "@dam/server-kit/generated/prisma/client";
import { getPrisma } from "../db/prisma.server";

const MCP_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

export interface McpToolResult {
	content: Array<{ type: "text"; text: string }>;
	isError?: boolean;
}

export class IdempotencyError extends Error {
	constructor(message: string) {
		super(message);
		this.name = "IdempotencyError";
	}
}

/** 递归按键排序的稳定序列化，保证同一组参数得到同一哈希 */
function stableStringify(value: unknown): string {
	if (value === null || value === undefined) return "null";
	if (typeof value !== "object") return JSON.stringify(value) ?? "null";
	if (Array.isArray(value)) {
		return `[${value.map((item) => stableStringify(item)).join(",")}]`;
	}
	const record = value as Record<string, unknown>;
	const keys = Object.keys(record)
		.filter((key) => record[key] !== undefined)
		.sort();
	return `{${keys
		.map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
		.join(",")}}`;
}

export interface ExecuteIdempotencyOptions {
	tokenId: string;
	toolName: string;
	idempotencyKey?: string;
	/** 不包含 idempotencyKey 的工具参数 */
	args: Record<string, unknown>;
	run: () => Promise<McpToolResult>;
}

/**
 * 写操作幂等执行：
 * - 未传 idempotencyKey 时直接执行；
 * - 传入后按 (tokenId, toolName, key) 唯一，24 小时内相同参数直接重放首次结果；
 * - 相同 key 但参数不同 → 冲突错误；仍在处理中 → 提示稍后重试；
 * - 执行失败会删除 pending 记录，允许客户端用同一个 key 重试。
 */
export async function executeWithIdempotency(
	options: ExecuteIdempotencyOptions,
): Promise<McpToolResult> {
	const rawKey = options.idempotencyKey?.trim();
	if (!rawKey) return options.run();

	if (rawKey.length < 8 || rawKey.length > 128) {
		throw new IdempotencyError("idempotencyKey 长度需在 8-128 个字符之间");
	}

	const prisma = getPrisma();
	const now = new Date();
	const requestHash = createHash("sha256")
		.update(stableStringify(options.args))
		.digest("hex");

	const whereUnique = {
		tokenId_toolName_idempotencyKey: {
			tokenId: options.tokenId,
			toolName: options.toolName,
			idempotencyKey: rawKey,
		},
	};

	// 顺手清理已过期的同 key 记录，避免阻塞复用
	await prisma.mcpIdempotencyKey
		.deleteMany({
			where: {
				tokenId: options.tokenId,
				toolName: options.toolName,
				idempotencyKey: rawKey,
				expiresAt: { lt: now },
			},
		})
		.catch(() => {
			// 清理失败不阻塞主流程
		});

	const replay = (record: {
		requestHash: string;
		status: string;
		responseJson: Prisma.JsonValue | null;
	}): McpToolResult | null => {
		if (record.requestHash !== requestHash) {
			throw new IdempotencyError(
				"该 idempotencyKey 已被用于不同参数，请更换幂等键或保持参数一致",
			);
		}
		if (record.status === "completed" && record.responseJson != null) {
			return record.responseJson as unknown as McpToolResult;
		}
		throw new IdempotencyError(
			"相同 idempotencyKey 的请求仍在处理中，请稍后重试",
		);
	};

	const existing = await prisma.mcpIdempotencyKey.findUnique({
		where: whereUnique,
	});
	if (existing) {
		const result = replay(existing);
		if (result) return result;
	}

	let recordId: string;
	try {
		const created = await prisma.mcpIdempotencyKey.create({
			data: {
				tokenId: options.tokenId,
				toolName: options.toolName,
				idempotencyKey: rawKey,
				requestHash,
				status: "pending",
				expiresAt: new Date(now.getTime() + MCP_IDEMPOTENCY_TTL_MS),
			},
		});
		recordId = created.id;
	} catch (error) {
		// 并发请求同时抢占同一个 key：读取已存在的记录决定重放或报冲突
		const raced = await prisma.mcpIdempotencyKey.findUnique({
			where: whereUnique,
		});
		if (raced) {
			const result = replay(raced);
			if (result) return result;
		}
		throw error;
	}

	try {
		const result = await options.run();
		await prisma.mcpIdempotencyKey.update({
			where: { id: recordId },
			data: {
				status: "completed",
				responseJson: result as unknown as Prisma.InputJsonValue,
				completedAt: new Date(),
			},
		});
		return result;
	} catch (error) {
		await prisma.mcpIdempotencyKey
			.delete({ where: { id: recordId } })
			.catch(() => {
				// 清理失败允许记录过期自动失效
			});
		throw error;
	}
}
