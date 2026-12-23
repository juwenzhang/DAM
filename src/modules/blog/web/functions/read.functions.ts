import { createServerFn } from "@tanstack/react-start";
import type { Post, PostMeta } from "#/modules/blog/domain/post";
import { buildPostPreview } from "#/modules/blog/domain/preview";
import {
	findPostForViewer,
	listPublishedPosts,
	recordPostView,
} from "#/modules/blog/infrastructure/post.repository.server";
import { searchPublicPosts } from "#/modules/blog/infrastructure/search.repository.server";

/**
 * 数据访问一律走 Server Functions：
 * 远程优先级：Redis 缓存 → PostgreSQL/MongoDB → ImageKit。
 * 未登录访客可查看约前一半正文预览，登录后解锁完整正文；私有文章仅站长/作者可见。
 */
export const getPosts = createServerFn({ method: "GET" }).handler(
	async (): Promise<PostMeta[]> => {
		const posts = await listPublishedPosts();
		return posts.map(({ filePath: _filePath, ...rest }) => rest);
	},
);

export const getPostBySlug = createServerFn({ method: "GET" })
	.validator((data: unknown) => {
		if (typeof data !== "string" || data.length === 0) {
			throw new Error("invalid slug");
		}
		return data;
	})
	.handler(async (ctx): Promise<Post | undefined> => {
		const slug = ctx.data;
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		let siteUserId: string | null = null;
		if (viewer.signedIn) {
			const { findSiteUserId } = await import("#/features/users/users.server");
			siteUserId = await findSiteUserId(viewer);
		}
		const post = await findPostForViewer(slug, {
			isOwner: viewer.isOwner,
			userId: siteUserId,
		});
		if (!post) return undefined;

		if (!viewer.signedIn) {
			const { filePath: _filePath, ...safePost } = post;
			const preview = buildPostPreview(post.html, post.toc);
			return {
				...safePost,
				html: preview.html,
				toc: preview.toc,
				restricted: true,
			};
		}
		return { ...post, restricted: false };
	});

export const recordPostViewFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const slug =
			typeof data === "object" && data !== null && "slug" in data
				? (data as { slug?: unknown }).slug
				: data;
		if (
			typeof slug !== "string" ||
			!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim().toLowerCase())
		) {
			throw new Error("invalid slug");
		}
		return slug.trim().toLowerCase();
	})
	.handler(async (ctx): Promise<{ viewCount: number | null }> => {
		const viewCount = await recordPostView(ctx.data);
		return { viewCount };
	});

export const recordSearchTermFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const q =
			typeof data === "object" && data !== null && "q" in data
				? (data as { q?: unknown }).q
				: data;
		return typeof q === "string" ? q.slice(0, 80) : "";
	})
	.handler(async (ctx) => {
		const { getHotSearchTerms, recordSearchTerm } = await import(
			"#/modules/blog/infrastructure/search-terms.repository.server"
		);
		const result = await recordSearchTerm(ctx.data);
		return {
			...result,
			hotTerms: result.recorded ? await getHotSearchTerms() : [],
		};
	});

export const searchPostsFn = createServerFn({ method: "GET" })
	.validator((data: unknown) => {
		const payload =
			data && typeof data === "object" ? (data as Record<string, unknown>) : {};
		const readString = (key: string) =>
			typeof payload[key] === "string"
				? (payload[key] as string).trim().slice(0, 80)
				: "";
		return {
			q: readString("q"),
			tag: readString("tag"),
			collaborator: readString("collaborator"),
			limit: typeof payload.limit === "number" ? payload.limit : undefined,
			offset: typeof payload.offset === "number" ? payload.offset : undefined,
		};
	})
	.handler(async (ctx) => searchPublicPosts(ctx.data));
