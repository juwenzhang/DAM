import { createHash } from "node:crypto";
import {
	consumeRateLimitBucket,
	type RateLimitBucketResult,
} from "#/server/cache/redis.server";
import { apiError } from "#/server/http/api-response.server";

const WINDOW_SECONDS = 60;
const WINDOW_MS = WINDOW_SECONDS * 1000;
const LIMITS = {
	apiKey: 120,
	session: 120,
	anonymous: 40,
	ipUaGuard: 300,
} as const;

interface MemoryBucket {
	count: number;
	resetAt: number;
}

const globalForRateLimit = globalThis as unknown as {
	__damApiRateLimitBuckets?: Map<string, MemoryBucket>;
};

function buckets(): Map<string, MemoryBucket> {
	if (!globalForRateLimit.__damApiRateLimitBuckets) {
		globalForRateLimit.__damApiRateLimitBuckets = new Map();
	}
	return globalForRateLimit.__damApiRateLimitBuckets;
}

function hash(value: string): string {
	return createHash("sha256").update(value).digest("hex");
}

function clientIp(request: Request): string {
	return (
		request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
		request.headers.get("x-real-ip")?.trim() ||
		"unknown"
	);
}

function userAgent(request: Request): string {
	return request.headers.get("user-agent")?.trim().slice(0, 300) || "unknown";
}

function extractApiKey(request: Request): string | null {
	const authorization = request.headers.get("authorization");
	if (authorization !== null) {
		const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
		return match?.[1]?.trim() || null;
	}
	return request.headers.get("x-api-key")?.trim() || null;
}

function consumeMemory(
	key: string,
	cost: number,
	limit: number,
): RateLimitBucketResult {
	const store = buckets();
	const now = Date.now();
	const existing = store.get(key);
	if (!existing || existing.resetAt <= now) {
		const next = { count: cost, resetAt: now + WINDOW_MS };
		store.set(key, next);
		if (store.size > 10_000) {
			for (const [bucketKey, bucket] of store) {
				if (bucket.resetAt <= now) store.delete(bucketKey);
			}
		}
		return {
			allowed: cost <= limit,
			count: cost,
			resetSeconds: WINDOW_SECONDS,
		};
	}
	if (existing.count + cost > limit) {
		return {
			allowed: false,
			count: existing.count,
			resetSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
		};
	}
	existing.count += cost;
	return {
		allowed: true,
		count: existing.count,
		resetSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
	};
}

async function consume(
	key: string,
	cost: number,
	limit: number,
): Promise<RateLimitBucketResult> {
	const redisResult = await consumeRateLimitBucket(
		key,
		cost,
		limit,
		WINDOW_SECONDS,
	);
	return redisResult ?? consumeMemory(key, cost, limit);
}

function rateLimitResponse(
	result: RateLimitBucketResult,
	limit: number,
	scope: "ip-ua" | "api-key" | "session" | "anonymous",
): Response {
	const retryAfter = Math.max(1, Math.ceil(result.resetSeconds));
	return apiError(
		429,
		"rate_limited",
		`Too many requests. Retry after ${retryAfter} seconds.`,
		{ scope, limit, retryAfterSeconds: retryAfter },
		{
			"Retry-After": String(retryAfter),
			"X-RateLimit-Limit": String(limit),
			"X-RateLimit-Remaining": "0",
			"X-RateLimit-Reset": String(retryAfter),
		},
	);
}

function requestCost(request: Request): number {
	const method = request.method.toUpperCase();
	if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
		return 1;
	}
	const pathname = new URL(request.url).pathname;
	if (pathname === "/api/v1/media" && method === "POST") return 10;
	return 3;
}

/**
 * `/api/v1` 分层防刷：
 * 1) 全局 IP + UA 桶兜底，防止轮换 API Key / 伪造请求头绕过；
 * 2) 优先按 API Key 哈希限额；Cookie 会话按会话哈希限额；匿名按 IP + UA 限额；
 * 3) 写操作权重高于读操作，媒体上传权重更高；
 * 4) Redis 原子固定窗口；Redis 不可用时降级为进程内内存桶。
 */
export async function enforceApiRateLimit(
	request: Request,
): Promise<Response | null> {
	const cost = requestCost(request);
	const ip = clientIp(request);
	const ua = userAgent(request);
	const fingerprint = hash(`${ip}|${ua}`);

	const guard = await consume(
		`api:rl:ip-ua:${fingerprint}`,
		cost,
		LIMITS.ipUaGuard,
	);
	if (!guard.allowed) {
		return rateLimitResponse(guard, LIMITS.ipUaGuard, "ip-ua");
	}

	const apiKey = extractApiKey(request);
	if (apiKey) {
		const result = await consume(
			`api:rl:key:${hash(apiKey)}`,
			cost,
			LIMITS.apiKey,
		);
		if (!result.allowed) {
			return rateLimitResponse(result, LIMITS.apiKey, "api-key");
		}
		return null;
	}

	const cookie = request.headers.get("cookie");
	if (cookie) {
		const result = await consume(
			`api:rl:session:${hash(cookie)}`,
			cost,
			LIMITS.session,
		);
		if (!result.allowed) {
			return rateLimitResponse(result, LIMITS.session, "session");
		}
		return null;
	}

	const result = await consume(
		`api:rl:anon:${fingerprint}`,
		cost,
		LIMITS.anonymous,
	);
	if (!result.allowed) {
		return rateLimitResponse(result, LIMITS.anonymous, "anonymous");
	}
	return null;
}
