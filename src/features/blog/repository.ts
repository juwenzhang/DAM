import { fetchImageKitText } from "#/features/media/imagekit.server";
import { imagekitUrl } from "#/features/media/imagekit-paths";
import { getMongoCollection } from "#/features/media/mongo.server";
import {
	cacheGetJson,
	cacheSetJson,
	getBlogCacheVersion,
} from "#/features/media/redis.server";
import { PostStatus, type Prisma } from "#/generated/prisma/client";
import { getPrisma } from "#/lib/prisma.server";
import {
	BLOG_CACHE_SCHEMA,
	type Post,
	type PostMeta,
	type TocItem,
} from "./index";
import { parseMarkdown } from "./markdown";

type PostWithRelations = Prisma.PostGetPayload<{
	include: {
		translations: true;
		tags: { include: { tag: true } };
	};
}>;

interface PostDocument {
	_id: string;
	slug: string;
	version: string;
	contentHash: string;
	status: "draft" | "published";
	meta: Record<string, unknown>;
	html: string;
	toc: TocItem[];
	sourceMarkdown: string;
	updatedAt: string;
}

const CACHE_SCHEMA = BLOG_CACHE_SCHEMA;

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
		where: { status: PostStatus.PUBLISHED },
		orderBy: [{ publishedDate: "desc" }, { createdAt: "desc" }],
		include: { translations: true, tags: { include: { tag: true } } },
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
		where: { slug, status: PostStatus.PUBLISHED },
		include: { translations: true, tags: { include: { tag: true } } },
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
			if (
				doc &&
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

/** 列表数据：Redis → PostgreSQL；异常时返回空列表避免整页崩溃 */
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

/** 详情数据：Redis → PostgreSQL + Mongo → ImageKit；异常时返回空 */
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

/** 记录一次文章阅读并返回最新阅读数；文章不存在或未发布时返回 null */
export async function recordPostView(slug: string): Promise<number | null> {
	try {
		const prisma = getPrisma();
		const updated = await prisma.post.updateMany({
			where: { slug, status: PostStatus.PUBLISHED },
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
