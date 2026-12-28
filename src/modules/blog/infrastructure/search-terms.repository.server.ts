import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "@dam/server-kit/cache/redis.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";

const HOT_SEARCH_CACHE_KEY = "blog:hot-searches:s1";
const HOT_SEARCH_CACHE_TTL_SECONDS = 60;
export const HOT_SEARCH_DEFAULT_LIMIT = 8;
const MAX_TERM_LENGTH = 40;

export interface HotSearchTerm {
	query: string;
	count: number;
}

export function normalizeSearchTerm(value: unknown): string {
	if (typeof value !== "string") return "";
	return value
		.trim()
		.toLowerCase()
		.replace(/\s+/g, " ")
		.slice(0, MAX_TERM_LENGTH);
}

/** 记录一次有效搜索：PG upsert 计数 + 删除 Redis 热词缓存 */
export async function recordSearchTerm(
	rawQuery: unknown,
): Promise<{ recorded: boolean; query: string }> {
	const query = normalizeSearchTerm(rawQuery);
	if (query.length < 2) return { recorded: false, query };
	try {
		const prisma = getPrisma();
		await prisma.blogSearchTerm.upsert({
			where: { query },
			create: { query, count: 1 },
			update: {
				count: { increment: 1 },
				lastSearchedAt: new Date(),
			},
		});
		await deleteCacheKey(HOT_SEARCH_CACHE_KEY);
		return { recorded: true, query };
	} catch (error) {
		console.warn(
			"[search] 记录搜索热词失败：",
			error instanceof Error ? error.message : error,
		);
		return { recorded: false, query };
	}
}

/** 获取搜索热词：Redis 短缓存 → PostgreSQL 聚合排序 */
export async function getHotSearchTerms(
	limit = HOT_SEARCH_DEFAULT_LIMIT,
): Promise<HotSearchTerm[]> {
	const safeLimit = Math.min(Math.max(limit, 1), 20);
	try {
		const cached = await cacheGetJson<{ terms: HotSearchTerm[] }>(
			HOT_SEARCH_CACHE_KEY,
		);
		if (cached && Array.isArray(cached.terms)) {
			return cached.terms.slice(0, safeLimit);
		}
		const prisma = getPrisma();
		const rows = await prisma.blogSearchTerm.findMany({
			orderBy: [{ count: "desc" }, { lastSearchedAt: "desc" }],
			take: safeLimit,
			select: { query: true, count: true },
		});
		const terms = rows.map((row) => ({
			query: row.query,
			count: row.count,
		}));
		await cacheSetJson(
			HOT_SEARCH_CACHE_KEY,
			{ terms },
			HOT_SEARCH_CACHE_TTL_SECONDS,
		);
		return terms;
	} catch (error) {
		console.warn(
			"[search] 读取搜索热词失败：",
			error instanceof Error ? error.message : error,
		);
		return [];
	}
}
