import { createServerFn } from "@tanstack/react-start";
import type { Post, PostMeta } from "./index";
import { buildPostPreview } from "./preview";
import { findPublishedPost, listPublishedPosts } from "./repository";

/**
 * 数据访问一律走 Server Functions：
 * 远程优先级：Redis 缓存 → PostgreSQL/MongoDB → ImageKit。
 * 未登录访客可查看约前一半正文预览，登录后解锁完整正文。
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
		const post = await findPublishedPost(slug);
		if (!post) return undefined;

		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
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
