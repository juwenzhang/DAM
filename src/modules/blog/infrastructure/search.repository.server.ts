import type { PostCollaboratorView, PostMeta } from "@dam/domain/blog/post";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	PostStatus,
	PostVisibility,
	type Prisma,
} from "@dam/server-kit/generated/prisma/client";
import {
	mapPostToMeta,
	type PostWithRelations,
	postInclude,
} from "#/modules/blog/infrastructure/post.repository.server";
import {
	getHotSearchTerms,
	type HotSearchTerm,
} from "#/modules/blog/infrastructure/search-terms.repository.server";

export interface BlogSearchParams {
	q?: string;
	tag?: string;
	collaborator?: string;
	limit?: number;
	offset?: number;
}

export interface BlogFilterOptionCollaborator {
	login: string;
	name: string;
	avatarUrl: string | null;
}

export interface BlogSearchResult {
	posts: PostMeta[];
	total: number;
	totalPublished: number;
	tags: string[];
	collaborators: BlogFilterOptionCollaborator[];
	hotTerms: HotSearchTerm[];
	query: {
		q: string;
		tag: string;
		collaborator: string;
	};
}

function countOccurrences(haystack: string, needle: string): number {
	if (!haystack || !needle) return 0;
	let count = 0;
	let index = haystack.indexOf(needle);
	while (index !== -1) {
		count += 1;
		index = haystack.indexOf(needle, index + needle.length);
		if (count >= 20) break;
	}
	return count;
}

/** 计算文章与搜索词的相关度：标题 > 标签 > 摘要 > slug > 正文出现次数 */
export function scorePostRelevance(
	post: PostWithRelations,
	keyword: string,
): number {
	const kw = keyword.trim().toLowerCase();
	if (!kw) return 0;
	const title = post.title.toLowerCase();
	const en = post.translations.find((item) => item.locale === "en");
	const zh = post.translations.find((item) => item.locale === "zh-CN");
	const titleEn = (en?.title || "").toLowerCase();
	const description = (zh?.description || post.description).toLowerCase();
	const descriptionEn = (en?.description || "").toLowerCase();
	const slug = post.slug.toLowerCase();
	const tags = post.tags.map((item) => item.tag.slug.toLowerCase());
	const searchText = (post.searchText || "").toLowerCase();

	let score = 0;
	if (title === kw) score += 1000;
	else if (title.startsWith(kw)) score += 520;
	else if (title.includes(kw)) score += 320;

	if (titleEn === kw) score += 760;
	else if (titleEn.includes(kw)) score += 240;

	if (tags.includes(kw)) score += 260;
	else if (tags.some((tag) => tag.includes(kw))) score += 140;

	if (description.includes(kw)) score += 170;
	if (descriptionEn.includes(kw)) score += 120;
	if (slug.includes(kw)) score += 150;

	score += Math.min(countOccurrences(searchText, kw) * 12, 120);
	return score;
}

async function searchPublicPostsUnsafe(
	params: BlogSearchParams = {},
): Promise<BlogSearchResult> {
	const prisma = getPrisma();
	const q = params.q?.trim() ?? "";
	const tag = params.tag?.trim().toLowerCase() ?? "";
	const collaborator = params.collaborator?.trim().toLowerCase() ?? "";
	const keyword = q.toLowerCase();
	const limit = Math.min(Math.max(params.limit ?? 50, 1), 100);
	const offset = Math.max(params.offset ?? 0, 0);

	const baseWhere: Prisma.PostWhereInput = {
		status: PostStatus.PUBLISHED,
		visibility: PostVisibility.PUBLIC,
	};

	const where: Prisma.PostWhereInput = {
		...baseWhere,
		...(tag ? { tags: { some: { tag: { slug: tag } } } } : {}),
		...(collaborator
			? {
					collaborators: {
						some: { user: { githubLogin: collaborator } },
					},
				}
			: {}),
		...(keyword
			? {
					OR: [
						{ title: { contains: keyword, mode: "insensitive" } },
						{ description: { contains: keyword, mode: "insensitive" } },
						{ searchText: { contains: keyword, mode: "insensitive" } },
					],
				}
			: {}),
	};

	const [posts, total, totalPublished, tagRows, collaboratorRows, hotTerms] =
		await Promise.all([
			prisma.post.findMany({
				where,
				orderBy: [{ publishedDate: "desc" }, { createdAt: "desc" }],
				take: 500,
				include: postInclude,
			}),
			prisma.post.count({ where }),
			prisma.post.count({ where: baseWhere }),
			prisma.tag.findMany({
				where: {
					posts: {
						some: {
							post: {
								status: PostStatus.PUBLISHED,
								visibility: PostVisibility.PUBLIC,
							},
						},
					},
				},
				orderBy: { slug: "asc" },
				select: { slug: true },
			}),
			prisma.user.findMany({
				where: {
					collaborators: {
						some: {
							post: {
								status: PostStatus.PUBLISHED,
								visibility: PostVisibility.PUBLIC,
							},
						},
					},
				},
				orderBy: { githubLogin: "asc" },
				select: { githubLogin: true, name: true, avatarUrl: true },
			}),
			getHotSearchTerms(),
		]);

	let ranked = posts;
	if (keyword) {
		ranked = posts
			.map((post) => ({ post, score: scorePostRelevance(post, keyword) }))
			.sort((left, right) => {
				if (right.score !== left.score) return right.score - left.score;
				return (
					right.post.publishedDate.getTime() - left.post.publishedDate.getTime()
				);
			})
			.map((item) => item.post);
	}

	return {
		posts: ranked.slice(offset, offset + limit).map(mapPostToMeta),
		total,
		totalPublished,
		tags: tagRows.map((row) => row.slug),
		collaborators: collaboratorRows.map((row) => ({
			login: row.githubLogin,
			name: row.name,
			avatarUrl: row.avatarUrl,
		})),
		hotTerms,
		query: { q, tag, collaborator },
	};
}

/** 公开文章搜索：异常时返回空结果，避免数据库不可用时整页崩溃 */
export async function searchPublicPosts(
	params: BlogSearchParams = {},
): Promise<BlogSearchResult> {
	const query = {
		q: params.q?.trim() ?? "",
		tag: params.tag?.trim().toLowerCase() ?? "",
		collaborator: params.collaborator?.trim().toLowerCase() ?? "",
	};
	try {
		return await searchPublicPostsUnsafe(params);
	} catch (error) {
		console.warn(
			"[blog] 搜索文章失败，返回空结果：",
			error instanceof Error ? error.message : error,
		);
		return {
			posts: [],
			total: 0,
			totalPublished: 0,
			tags: [],
			collaborators: [],
			hotTerms: [],
			query,
		};
	}
}

export type { PostCollaboratorView };
