import Redis from "ioredis";

const globalForRedis = globalThis as unknown as {
	__damRedis?: Redis | null;
};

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
	if (client.status === "connecting" || client.status === "connect") return;
	await client.connect();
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
