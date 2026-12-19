import { createServerFn } from "@tanstack/react-start";
import { readPostMarkdown, readPostsIndex } from "./content";
import type { Post, PostMeta } from "./index";
import { parseMarkdown } from "./markdown";

/**
 * 数据访问一律走 Server Functions：
 * Markdown 内容由构建期 import.meta.glob 内联，客户端仅拿到 RPC 存根。
 */
async function readPosts(): Promise<PostMeta[]> {
	return readPostsIndex();
}

export const getPosts = createServerFn({ method: "GET" }).handler(
	async (): Promise<PostMeta[]> => readPosts(),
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
		const posts = await readPosts();
		const entry = posts.find((post) => post.slug === slug);
		if (!entry) return undefined;

		const source = readPostMarkdown(entry.filePath);
		if (!source) return undefined;
		const { html, toc } = await parseMarkdown(source);
		return { ...entry, html, toc };
	});
