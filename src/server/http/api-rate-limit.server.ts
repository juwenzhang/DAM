import { createHash } from "node:crypto";
import { SESSION_COOKIE_NAME } from "#/modules/auth/infrastructure/session.server";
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
	/** 纯 IP 兜底：防止通过轮换 User-Agent / 指纹绕过匿名与设备桶 */
	ipGuard: 900,
	/** IP + 设备指纹：较粗粒度兜底，限制同一设备短时间突发请求 */
	ipDeviceGuard: 300,
} as const;

const CLIENT_HINT_HEADERS = [
	"sec-ch-ua",
	"sec-ch-ua-mobile",
	"sec-ch-ua-platform",
	"sec-ch-ua-platform-version",
	"sec-ch-ua-arch",
	"sec-ch-ua-model",
] as const;

const DEVICE_ID_HEADERS = ["x-device-fingerprint", "x-device-id"] as const;
const MAX_SIGNAL_LENGTH = 256;
const MAX_DEVICE_ID_LENGTH = 128;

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

function normalizeSignal(value: string | null, maxLength = MAX_SIGNAL_LENGTH) {
	if (!value) return "";
	return value.trim().toLowerCase().replace(/\s+/g, " ").slice(0, maxLength);
}

function userAgent(request: Request): string {
	return normalizeSignal(request.headers.get("user-agent")) || "unknown";
}

function acceptLanguage(request: Request): string {
	const raw = request.headers.get("accept-language");
	if (!raw) return "unknown";
	const normalized = raw
		.split(",")
		.map((part) => part.trim().toLowerCase())
		.filter(Boolean)
		.sort()
		.join(",")
		.slice(0, 120);
	return normalized || "unknown";
}

function clientHints(request: Request): string {
	return CLIENT_HINT_HEADERS.map(
		(header) => normalizeSignal(request.headers.get(header), 120) || "-",
	).join("|");
}

/**
 * 可选客户端稳定设备标识（仅作限流辅助信号，不能作为身份凭证）：
 * 只接受受限字符集，且始终与 IP、UA、语言、Client Hints 一起哈希。
 */
function clientDeviceId(request: Request): string {
	for (const header of DEVICE_ID_HEADERS) {
		const raw = request.headers.get(header)?.trim();
		if (
			!raw ||
			raw.length > MAX_DEVICE_ID_LENGTH ||
			!/^[A-Za-z0-9._:-]{8,128}$/.test(raw)
		) {
			continue;
		}
		return raw.toLowerCase();
	}
	return "";
}

function deviceFingerprint(request: Request, ip: string): string {
	const signals = [
		ip,
		userAgent(request),
		acceptLanguage(request),
		clientHints(request),
		clientDeviceId(request) || "-",
	];
	return hash(signals.join("\n"));
}

function extractApiKey(request: Request): string | null {
	const authorization = request.headers.get("authorization");
	if (authorization !== null) {
		const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
		return match?.[1]?.trim() || null;
	}
	return request.headers.get("x-api-key")?.trim() || null;
}

function extractSessionCookie(request: Request): string | null {
	const cookie = request.headers.get("cookie");
	if (!cookie) return null;
	for (const part of cookie.split(";")) {
		const trimmed = part.trim();
		const separator = trimmed.indexOf("=");
		if (separator <= 0) continue;
		const name = trimmed.slice(0, separator).trim();
		if (name !== SESSION_COOKIE_NAME) continue;
		const value = trimmed.slice(separator + 1).trim();
		return value || null;
	}
	return null;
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
	scope: "ip" | "ip-device" | "api-key" | "session" | "anonymous",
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
 * 1) 纯 IP 桶硬上限兜底，防止通过轮换 UA / 客户端指纹无限刷新桶；
 * 2) IP + 设备指纹桶（UA + Accept-Language + Client Hints + 可选 X-Device-Fingerprint）、
 *    所有原始信号只参与 SHA-256 哈希，不落库、不写日志；
 * 3) 优先按 API Key 哈希限额；仅识别 `dam_session` Cookie 后按会话哈希限额；
 * 4) 匿名请求按设备指纹限额；写操作权重高于读操作，媒体上传权重更高；
 * 5) Redis 原子固定窗口；Redis 不可用时降级为进程内内存桶。
 *
 * 说明：Client Hints / 客户端自报设备标识都可以被伪造或清除，设备指纹只用于抬高
 * 刷接口成本，不能替代鉴权，也不作为封禁依据；未知 / 缺失信号会退化为 "unknown"/"-"。
 */
export async function enforceApiRateLimit(
	request: Request,
): Promise<Response | null> {
	const cost = requestCost(request);
	const ip = clientIp(request);
	const ipHash = hash(ip);

	const ipGuard = await consume(`api:rl:ip:${ipHash}`, cost, LIMITS.ipGuard);
	if (!ipGuard.allowed) {
		return rateLimitResponse(ipGuard, LIMITS.ipGuard, "ip");
	}

	const fingerprint = deviceFingerprint(request, ip);
	const deviceGuard = await consume(
		`api:rl:ip-device:${fingerprint}`,
		cost,
		LIMITS.ipDeviceGuard,
	);
	if (!deviceGuard.allowed) {
		return rateLimitResponse(deviceGuard, LIMITS.ipDeviceGuard, "ip-device");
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

	const sessionCookie = extractSessionCookie(request);
	if (sessionCookie) {
		const result = await consume(
			`api:rl:session:${hash(sessionCookie)}`,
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
