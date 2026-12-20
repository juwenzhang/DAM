import { createServerFn } from "@tanstack/react-start";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const createShareLinkFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const slug =
			typeof data === "object" && data !== null && "slug" in data
				? (data as { slug?: unknown }).slug
				: data;
		if (typeof slug !== "string") throw new Error("无效的文章 slug");
		const normalized = slug.trim().toLowerCase();
		if (!SLUG_PATTERN.test(normalized)) throw new Error("无效的文章 slug");
		return normalized;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) {
			throw new Error("请先登录后再分享文章");
		}
		const { createPostShareLink } = await import("./share.server");
		return createPostShareLink(ctx.data, viewer);
	});

export const getSharedPostFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const token =
			typeof data === "object" && data !== null && "token" in data
				? (data as { token?: unknown }).token
				: data;
		if (typeof token !== "string") return "";
		const normalized = token.trim();
		return normalized.length > 200 ? "" : normalized;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		const { resolveSharedPost } = await import("./share.server");
		return resolveSharedPost(ctx.data, viewer);
	});
