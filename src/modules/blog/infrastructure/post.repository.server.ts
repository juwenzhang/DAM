import {
	BLOG_CACHE_SCHEMA,
	type Post,
	type PostCollaboratorView,
	type PostMeta,
	type TocItem,
} from "@dam/domain/blog/post";
import { imagekitUrl } from "@dam/domain/media/imagekit-paths";
import { fetchImageKitText } from "@dam/media/imagekit.server";
import {
	cacheGetJson,
	cacheSetJson,
	getBlogCacheVersion,
} from "@dam/server-kit/cache/redis.server";
import { getMongoCollection } from "@dam/server-kit/db/mongo.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	PostCollaboratorRole,
	PostStatus,
	PostVisibility,
	type Prisma,
} from "@dam/server-kit/generated/prisma/client";
import { parseMarkdown } from "#/modules/blog/infrastructure/markdown.server";

export const postInclude = {
	translations: true,
	tags: { include: { tag: true } },
	collaborators: {
		orderBy: { sortOrder: "asc" as const },
		include: {
			user: {
				select: { githubLogin: true, name: true, avatarUrl: true },
			},
		},
	},
} satisfies Prisma.PostInclude;

export type PostWithRelations = Prisma.PostGetPayload<{
	include: typeof postInclude;
}>;

interface PostDocument {
	_id: string;
	slug: string;
	version: string;
	contentHash: string;
	status: "draft" | "pending_review" | "published";
	visibility?: "public" | "private";
	meta: Record<string, unknown>;
	html: string;
	toc: TocItem[];
	sourceMarkdown: string;
	updatedAt: string;
}

const CACHE_SCHEMA = BLOG_CACHE_SCHEMA;

function mapCollaborators(post: PostWithRelations): PostCollaboratorView[] {
	return post.collaborators.map((row) => ({
		login: row.user.githubLogin,
		name: row.user.name,
		avatarUrl: row.user.avatarUrl,
		role:
			row.role === PostCollaboratorRole.AUTHOR
				? ("author" as const)
				: ("collaborator" as const),
	}));
}

export function mapPostToMeta(post: PostWithRelations): PostMeta {
	return mapMeta(post);
}

function mapMeta(post: PostWithRelations): PostMeta {
	const en = post.translations.find((item) => item.locale === "en");
	const zh = post.translations.find((item) => item.locale === "zh-CN");
	return {
		slug: post.slug,
		title: zh?.title || post.title,
		titleEn: en?.title || undefined,
		description: zh?.description || post.description,
		descriptionEn: en?.description || undefined,
		date: post.publishedDate.toISOString().slice(0, 10),
		tags: post.tags.map((item) => item.tag.slug),
		coverImage: post.coverImagePath ? imagekitUrl(post.coverImagePath) : "",
		viewCount: post.viewCount ?? 0,
		collaborators: mapCollaborators(post),
		visibility:
			post.visibility === PostVisibility.PRIVATE ? "private" : "public",
		filePath:
			post.markdownPath || `dam-posts/${post.slug}/${post.markdownVersion}.md`,
	};
}

async function listRemotePosts(): Promise<PostMeta[]> {
	const prisma = getPrisma();
	const version = await getBlogCacheVersion();
	const cacheKey = version ? `blog:index:v${version}:s${CACHE_SCHEMA}` : null;
	if (cacheKey) {
		const cached = await cacheGetJson<{
			cacheSchema: number;
			posts: PostMeta[];
		}>(cacheKey);
		if (cached?.cacheSchema === CACHE_SCHEMA && Array.isArray(cached.posts)) {
			return cached.posts.map((post) => ({
				...post,
				coverImage: imagekitUrl(post.coverImage),
			}));
		}
	}
	const posts = await prisma.post.findMany({
		where: {
			status: PostStatus.PUBLISHED,
			visibility: PostVisibility.PUBLIC,
		},
		orderBy: [{ publishedDate: "desc" }, { createdAt: "desc" }],
		include: postInclude,
	});
	const metas = posts.map(mapMeta);
	if (cacheKey) {
		await cacheSetJson(
			cacheKey,
			{ cacheSchema: CACHE_SCHEMA, posts: metas },
			300,
		);
	}
	return metas;
}

async function findRemotePost(slug: string): Promise<Post | null> {
	const prisma = getPrisma();
	const cacheVersion = await getBlogCacheVersion();
	const cacheKey = cacheVersion
		? `blog:post:${slug}:v${cacheVersion}:s${CACHE_SCHEMA}`
		: null;
	if (cacheKey) {
		const cached = await cacheGetJson<{
			cacheSchema: number;
			postVersion: string;
			post: Post;
		}>(cacheKey);
		if (cached?.cacheSchema === CACHE_SCHEMA && cached.post) {
			return {
				...cached.post,
				coverImage: imagekitUrl(cached.post.coverImage),
			};
		}
	}

	const post = await prisma.post.findFirst({
		where: {
			slug,
			status: PostStatus.PUBLISHED,
			visibility: PostVisibility.PUBLIC,
		},
		include: postInclude,
	});
	if (!post) return null;

	const meta = mapMeta(post);
	let html = "";
	let toc: TocItem[] = [];
	let sourceMarkdown = "";

	const collection = await getMongoCollection<PostDocument>("post_documents");
	if (collection) {
		try {
			const doc = await collection.findOne({ _id: slug });
			const docVisible = !doc?.visibility || doc.visibility === "public";
			if (
				doc &&
				doc.visibility !== "private" &&
				docVisible &&
				doc.version === post.markdownVersion &&
				doc.status === "published" &&
				doc.html
			) {
				html = doc.html;
				toc = Array.isArray(doc.toc) ? doc.toc : [];
				sourceMarkdown = doc.sourceMarkdown || "";
			}
		} catch {
			// Mongo 异常时继续回源 ImageKit
		}
	}

	if (!html) {
		if (!sourceMarkdown && post.markdownPath) {
			sourceMarkdown = (await fetchImageKitText(post.markdownPath)) || "";
		}
		if (!sourceMarkdown) return null;
		const parsed = await parseMarkdown(sourceMarkdown);
		html = parsed.html;
		toc = parsed.toc;
		if (collection) {
			try {
				await collection.replaceOne(
					{ _id: slug },
					{
						slug,
						version: post.markdownVersion,
						contentHash: post.contentHash,
						status: "published",
						visibility: "public",
						meta: meta as unknown as Record<string, unknown>,
						html,
						toc,
						sourceMarkdown,
						updatedAt: new Date().toISOString(),
					},
					{ upsert: true },
				);
			} catch {
				// ignore read-path cache write errors
			}
		}
	}

	const result: Post = {
		...meta,
		html,
		toc,
		updatedAt: post.updatedAt.toISOString(),
	};

	if (cacheKey) {
		await cacheSetJson(
			cacheKey,
			{
				cacheSchema: CACHE_SCHEMA,
				postVersion: post.markdownVersion,
				post: result,
			},
			3600,
		);
	}
	return result;
}

/** 列表数据：Redis → PostgreSQL；异常时返回空列表避免整页崩溃（仅公开已发布） */
export async function listPublishedPosts(): Promise<PostMeta[]> {
	try {
		return await listRemotePosts();
	} catch (error) {
		console.warn(
			"[blog] 远程列表读取失败，返回空列表：",
			error instanceof Error ? error.message : error,
		);
		return [];
	}
}

/** 公开详情：Redis → PostgreSQL + Mongo → ImageKit；异常时返回空 */
export async function findPublishedPost(slug: string): Promise<Post | null> {
	try {
		return await findRemotePost(slug);
	} catch (error) {
		console.warn(
			"[blog] 远程详情读取失败：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}

/** 私有 / 非公开文章详情：仅站长与作者本人可读，不读写共享公共缓存 */
export async function findPostForViewer(
	slug: string,
	access: { isOwner: boolean; userId: string | null },
): Promise<Post | null> {
	const publicPost = await findPublishedPost(slug);
	if (publicPost) return publicPost;

	try {
		const prisma = getPrisma();
		const post = await prisma.post.findUnique({
			where: { slug },
			include: postInclude,
		});
		if (!post) return null;
		if (post.status !== PostStatus.PUBLISHED) return null;
		const canAccess =
			access.isOwner ||
			(Boolean(access.userId) && post.authorUserId === access.userId);
		if (!canAccess) return null;

		const meta = mapMeta(post);
		let html = "";
		let toc: TocItem[] = [];
		let sourceMarkdown = "";
		const collection = await getMongoCollection<PostDocument>("post_documents");
		if (collection) {
			try {
				const doc = await collection.findOne({ _id: slug });
				if (doc && doc.version === post.markdownVersion) {
					html = doc.html || "";
					toc = Array.isArray(doc.toc) ? doc.toc : [];
					sourceMarkdown = doc.sourceMarkdown || "";
				}
			} catch {
				// fallback below
			}
		}
		if (!html && post.markdownPath) {
			sourceMarkdown =
				sourceMarkdown || (await fetchImageKitText(post.markdownPath)) || "";
		}
		if (!html && sourceMarkdown) {
			const parsed = await parseMarkdown(sourceMarkdown);
			html = parsed.html;
			toc = parsed.toc;
		}
		if (!html) return null;

		return {
			...meta,
			html,
			toc,
			visibility:
				post.visibility === PostVisibility.PRIVATE ? "private" : "public",
			restricted: false,
			updatedAt: post.updatedAt.toISOString(),
		};
	} catch (error) {
		console.warn(
			"[blog] 私有详情读取失败：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}

/** 记录一次文章阅读并返回最新阅读数；仅公开已发布文章 */
export async function recordPostView(slug: string): Promise<number | null> {
	try {
		const prisma = getPrisma();
		const updated = await prisma.post.updateMany({
			where: {
				slug,
				status: PostStatus.PUBLISHED,
				visibility: PostVisibility.PUBLIC,
			},
			data: { viewCount: { increment: 1 } },
		});
		if (updated.count === 0) return null;
		const post = await prisma.post.findUnique({
			where: { slug },
			select: { viewCount: true },
		});
		return post?.viewCount ?? null;
	} catch (error) {
		console.warn(
			"[blog] 记录阅读数失败：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}
