import Redis from "ioredis";

const globalForRedis = globalThis as unknown as {
	__damRedis?: Redis | null;
};
const MAX_CACHED_BUFFER_BYTES = 1024 * 1024; // 1MB

function getRedis(): Redis | null {
	if (globalForRedis.__damRedis !== undefined) return globalForRedis.__damRedis;
	const url = process.env.REDIS_URL;
	if (!url) {
		globalForRedis.__damRedis = null;
		return null;
	}
	const client = new Redis(url, {
		lazyConnect: true,
		maxRetriesPerRequest: 1,
		enableOfflineQueue: false,
		connectTimeout: 5_000,
	});
	// 避免未捕获的 error 事件导致进程崩溃
	let logged = false;
	client.on("error", (error) => {
		if (!logged) {
			logged = true;
			console.warn("[redis] 连接异常，缓存降级：", error.message);
		}
	});
	globalForRedis.__damRedis = client;
	return client;
}

async function ensureConnected(client: Redis): Promise<void> {
	if (client.status === "ready") return;
	if (client.status === "wait") {
		await client.connect();
		return;
	}
	// 其他并发调用可能正在连接（connecting / connect / reconnecting），
	// 必须等待 ready，否则在 enableOfflineQueue=false 下命令会直接失败导致缓存未失效。
	await new Promise<void>((resolve, reject) => {
		const finish = (error?: Error) => {
			clearTimeout(timer);
			client.off("ready", onReady);
			client.off("error", onError);
			if (error) reject(error);
			else resolve();
		};
		const onReady = () => finish();
		const onError = (error: Error) => finish(error);
		const timer = setTimeout(() => finish(new Error("Redis 连接超时")), 6_000);
		client.once("ready", onReady);
		client.once("error", onError);
		if (client.status === "ready") onReady();
	});
}

export async function cacheGetJson<T>(key: string): Promise<T | null> {
	const client = getRedis();
	if (!client) return null;
	try {
		await ensureConnected(client);
		const raw = await client.get(key);
		if (!raw) return null;
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

export async function cacheSetJson(
	key: string,
	value: unknown,
	ttlSeconds: number,
): Promise<void> {
	const client = getRedis();
	if (!client) return;
	try {
		await ensureConnected(client);
		await client.set(key, JSON.stringify(value), "EX", ttlSeconds);
	} catch {
		// 缓存失败不影响主流程
	}
}

export async function cacheGetBuffer(key: string): Promise<Buffer | null> {
	const client = getRedis();
	if (!client) return null;
	try {
		await ensureConnected(client);
		const raw = await client.getBuffer(key);
		return raw && raw.length > 0 ? raw : null;
	} catch {
		// 缓存读取失败不影响主流程
		return null;
	}
}

export async function cacheSetBuffer(
	key: string,
	value: Buffer,
	ttlSeconds: number,
): Promise<void> {
	const client = getRedis();
	if (!client) return;
	if (!value || value.length === 0 || value.length > MAX_CACHED_BUFFER_BYTES) {
		return;
	}
	try {
		await ensureConnected(client);
		await client.set(key, value, "EX", ttlSeconds);
	} catch {
		// 缓存写入失败不影响主流程
	}
}

export async function bumpBlogCacheVersion(): Promise<number | null> {
	const client = getRedis();
	if (!client) return null;
	try {
		await ensureConnected(client);
		return await client.incr("blog:version");
	} catch {
		return null;
	}
}

export async function getBlogCacheVersion(): Promise<string | null> {
	const client = getRedis();
	if (!client) return null;
	try {
		await ensureConnected(client);
		const version = await client.get("blog:version");
		return version ?? "0";
	} catch {
		return null;
	}
}

export async function deleteCacheKey(key: string): Promise<void> {
	const client = getRedis();
	if (!client) return;
	try {
		await ensureConnected(client);
		await client.del(key);
	} catch {
		// ignore
	}
}

export interface RateLimitBucketResult {
	allowed: boolean;
	count: number;
	resetSeconds: number;
}

const RATE_LIMIT_LUA = `
local current = tonumber(redis.call('GET', KEYS[1]) or '0')
local cost = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local window = tonumber(ARGV[3])
if current + cost > limit then
  local ttl = redis.call('TTL', KEYS[1])
  if ttl < 0 then ttl = window end
  return {0, current, ttl}
end
local nextValue = redis.call('INCRBY', KEYS[1], cost)
if nextValue == cost then
  redis.call('EXPIRE', KEYS[1], window)
end
local ttl = redis.call('TTL', KEYS[1])
if ttl < 0 then
  redis.call('EXPIRE', KEYS[1], window)
  ttl = window
end
return {1, nextValue, ttl}
`;

/**
 * Redis 固定窗口限流：通过 Lua 原子执行「检查 + 递增 + 设置过期」。
 * Redis 不可用时返回 null，由调用方降级到进程内内存桶。
 */
export async function consumeRateLimitBucket(
	key: string,
	cost: number,
	limit: number,
	windowSeconds: number,
): Promise<RateLimitBucketResult | null> {
	const client = getRedis();
	if (!client) return null;
	try {
		await ensureConnected(client);
		const raw = await client.eval(
			RATE_LIMIT_LUA,
			1,
			key,
			String(cost),
			String(limit),
			String(windowSeconds),
		);
		if (!Array.isArray(raw) || raw.length < 3) return null;
		const allowed = Number(raw[0]) === 1;
		const count = Number(raw[1]);
		const resetSeconds = Number(raw[2]);
		if (!Number.isFinite(count) || !Number.isFinite(resetSeconds)) {
			return null;
		}
		return {
			allowed,
			count,
			resetSeconds: Math.max(0, resetSeconds),
		};
	} catch {
		return null;
	}
}
