import { createServerFn } from "@tanstack/react-start";
import type { PostEditorInput, PublishResult } from "./publish.server";

export const savePostFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		if (!data || typeof data !== "object") {
			throw new Error("无效的文章数据");
		}
		return data as PostEditorInput;
	})
	.handler(async (ctx): Promise<PublishResult> => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { publishPost } = await import("./publish.server");
		return publishPost(ctx.data);
	});

export const parseMarkdownImportFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const raw =
			typeof data === "object" && data !== null
				? (data as { raw?: unknown; filename?: unknown })
				: {};
		if (typeof raw.raw !== "string" || raw.raw.length === 0) {
			throw new Error("Markdown 内容为空");
		}
		return {
			raw: raw.raw.slice(0, 500_000),
			filename:
				typeof raw.filename === "string"
					? raw.filename.slice(0, 200)
					: undefined,
		};
	})
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { parseImportedMarkdown } = await import("./publish.server");
		return parseImportedMarkdown(ctx.data.raw, ctx.data.filename);
	});

export const getEditablePostFn = createServerFn({ method: "GET" })
	.validator((data: unknown) => {
		if (typeof data !== "string" || !data.trim()) {
			throw new Error("invalid slug");
		}
		return data.trim();
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.isOwner) {
			return { allowed: false, post: null, coverImageUrl: undefined };
		}
		const { getEditablePost } = await import("./publish.server");
		const { imagekitUrl } = await import("#/features/media/imagekit-paths");
		const post = await getEditablePost(ctx.data);
		return {
			allowed: true,
			post,
			coverImageUrl:
				post?.coverImage && !/^https?:\/\//i.test(post.coverImage)
					? imagekitUrl(post.coverImage)
					: post?.coverImage,
		};
	});

export const listAdminPostsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.isOwner) return { allowed: false, posts: [] };
		const { listAdminPosts } = await import("./publish.server");
		return { allowed: true, posts: await listAdminPosts() };
	},
);
