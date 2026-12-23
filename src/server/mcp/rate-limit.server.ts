interface MemoryRateLimiterOptions {
	/** 时间窗口（毫秒） */
	windowMs: number;
	/** 窗口内最多请求次数 */
	max: number;
	/** 桶数量上限，超过后整体清空，避免内存无限增长 */
	maxBuckets?: number;
}

function clientIp(request: Request): string {
	return (
		request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
		request.headers.get("x-real-ip") ||
		"local"
	);
}

/**
 * 轻量内存限流器：按客户端 IP 统计固定时间窗口内的请求次数。
 * 每个 MCP 端点各自创建一个实例，保持独立配额。
 */
export function createMemoryRateLimiter(
	options: MemoryRateLimiterOptions,
): (request: Request) => boolean {
	const maxBuckets = options.maxBuckets ?? 5000;
	const buckets = new Map<string, number[]>();

	return (request: Request): boolean => {
		const ip = clientIp(request);
		const now = Date.now();
		const recent = (buckets.get(ip) ?? []).filter(
			(timestamp) => now - timestamp < options.windowMs,
		);
		if (recent.length >= options.max) {
			buckets.set(ip, recent);
			return false;
		}
		recent.push(now);
		buckets.set(ip, recent);
		if (buckets.size > maxBuckets) buckets.clear();
		return true;
	};
}
