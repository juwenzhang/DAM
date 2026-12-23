import { createServerFn } from "@tanstack/react-start";
import type {
	PostEditorInput,
	PublishResult,
} from "#/modules/blog/application/publish.service.server";

type SavePostPayload = PostEditorInput & {
	coverImageDataUrl?: string;
};

const MAX_COVER_DATA_URL_LENGTH = 8 * 1024 * 1024;
const MAX_PREVIEW_CONTENT_LENGTH = 300_000;
const PREVIEW_CACHE_TTL_MS = 10 * 60 * 1000;
const PREVIEW_CACHE_MAX_ENTRIES = 12;

interface CoverPreviewResponse {
	dataUrl: string;
	source: "imglink" | "fallback";
	promptSource: "provided" | "ai" | "local";
	promptHash: string;
}

const coverPreviewCache = new Map<
	string,
	{ expiresAt: number; value: CoverPreviewResponse }
>();

function decodeCoverDataUrl(value: unknown): Buffer | undefined {
	if (typeof value !== "string" || !value.trim()) return undefined;
	if (value.length > MAX_COVER_DATA_URL_LENGTH) {
		throw new Error("封面图片数据过大");
	}
	const match =
		/^data:image\/(?:webp|png|jpeg);base64,([A-Za-z0-9+/=]+)$/i.exec(value);
	if (!match) throw new Error("无效的封面图片数据");
	const buffer = Buffer.from(match[1], "base64");
	if (buffer.length === 0) throw new Error("封面图片数据为空");
	return buffer;
}

function readString(value: unknown, maxLength: number): string {
	return typeof value === "string" ? value.slice(0, maxLength) : "";
}

function readTags(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value
		.filter((tag): tag is string => typeof tag === "string")
		.map((tag) => tag.trim().toLowerCase())
		.filter(Boolean)
		.slice(0, 30);
}

function readCoverPreviewInput(data: unknown) {
	const payload =
		data && typeof data === "object" ? (data as Record<string, unknown>) : {};
	return {
		slug: readString(payload.slug, 120).trim().toLowerCase() || "preview",
		title: readString(payload.title, 200).trim(),
		description: readString(payload.description, 2000).trim(),
		tags: readTags(payload.tags),
		content: readString(payload.content, 4000),
		prompt: readString(payload.prompt, 1000).trim(),
	};
}

export const savePostFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		if (!data || typeof data !== "object") {
			throw new Error("无效的文章数据");
		}
		const payload = data as { coverImageDataUrl?: unknown };
		if (
			payload.coverImageDataUrl !== undefined &&
			payload.coverImageDataUrl !== "" &&
			typeof payload.coverImageDataUrl !== "string"
		) {
			throw new Error("无效的封面图片数据");
		}
		return data as SavePostPayload;
	})
	.handler(async (ctx): Promise<PublishResult> => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录");
		const { ensureSiteUser } = await import("#/features/users/users.server");
		const siteUser = await ensureSiteUser(viewer);
		if (!siteUser) throw new Error("无法读取用户信息");
		const { getPrisma } = await import("#/server/db/prisma.server");
		const existing = await getPrisma().post.findUnique({
			where: { slug: ctx.data.slug },
			select: { authorUserId: true },
		});
		let canEdit = viewer.isOwner;
		const { getViewerMcpCapabilities } = await import(
			"#/modules/mcp/infrastructure/tokens.server"
		);
		const capabilities = await getViewerMcpCapabilities(viewer);
		const hasWrite = capabilities.permissions.includes("posts:write");
		if (!canEdit && hasWrite) {
			if (existing) {
				canEdit = existing.authorUserId === siteUser.id;
			} else {
				canEdit = true;
			}
		}
		if (!canEdit) {
			throw new Error("需要 posts:write 权限，且只能编辑自己的文章");
		}
		if (!viewer.isOwner && ctx.data.status === "published") {
			throw new Error("发布文章需要站长审核，请保存草稿后提交审核");
		}
		const { coverImageDataUrl, ...postInput } = ctx.data;
		const coverBuffer = decodeCoverDataUrl(coverImageDataUrl);
		const { publishPost } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		return publishPost(
			{ ...postInput, authorUserId: existing?.authorUserId ?? siteUser.id },
			{ coverBuffer, actorUserId: siteUser.id },
		);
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
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录");
		const { parseImportedMarkdown } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		return parseImportedMarkdown(ctx.data.raw, ctx.data.filename);
	});

export const renderMarkdownPreviewFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			data && typeof data === "object" ? (data as { content?: unknown }) : {};
		if (typeof payload.content !== "string") {
			throw new Error("正文内容无效");
		}
		return { content: payload.content.slice(0, MAX_PREVIEW_CONTENT_LENGTH) };
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录");
		const { parseMarkdown } = await import(
			"#/modules/blog/infrastructure/markdown.server"
		);
		const parsed = await parseMarkdown(ctx.data.content);
		return { html: parsed.html, toc: parsed.toc };
	});

export const suggestCoverPromptFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => readCoverPreviewInput(data))
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录");
		const { resolveCoverPrompt } = await import(
			"#/features/media/cover.server"
		);
		const resolved = await resolveCoverPrompt(ctx.data, { forceAI: true });
		return {
			prompt: resolved.rawPrompt,
			source: resolved.source,
		};
	});

export const generateCoverPreviewFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => readCoverPreviewInput(data))
	.handler(async (ctx): Promise<CoverPreviewResponse> => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录");
		const input = ctx.data;
		const cacheKey = JSON.stringify([
			input.slug,
			input.prompt,
			input.prompt ? "" : input.title,
			input.prompt ? "" : input.description,
			input.prompt ? "" : input.tags,
			input.prompt ? "" : input.content,
		]);
		const now = Date.now();
		const cached = coverPreviewCache.get(cacheKey);
		if (cached && cached.expiresAt > now) {
			return cached.value;
		}
		if (cached) coverPreviewCache.delete(cacheKey);

		const { generateCoverBuffer } = await import(
			"#/features/media/cover.server"
		);
		const generated = await generateCoverBuffer({
			slug: input.slug,
			title: input.title,
			description: input.description,
			tags: input.tags,
			content: input.content,
			prompt: input.prompt || undefined,
		});
		const value: CoverPreviewResponse = {
			dataUrl: `data:image/webp;base64,${generated.buffer.toString("base64")}`,
			source: generated.source,
			promptSource: generated.promptSource,
			promptHash: generated.promptHash,
		};
		coverPreviewCache.set(cacheKey, {
			expiresAt: now + PREVIEW_CACHE_TTL_MS,
			value,
		});
		while (coverPreviewCache.size > PREVIEW_CACHE_MAX_ENTRIES) {
			const oldestKey = coverPreviewCache.keys().next().value;
			if (oldestKey === undefined) break;
			coverPreviewCache.delete(oldestKey);
		}
		return value;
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
		if (!viewer.signedIn) {
			return { allowed: false, post: null, coverImageUrl: undefined };
		}
		const { getEditablePost } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		const post = await getEditablePost(ctx.data);
		if (!viewer.isOwner) {
			const { findSiteUserId } = await import("#/features/users/users.server");
			const siteUserId = await findSiteUserId(viewer);
			if (!post || !siteUserId || post.authorUserId !== siteUserId) {
				return { allowed: false, post: null, coverImageUrl: undefined };
			}
		}
		const { imagekitUrl } = await import("#/features/media/imagekit-paths");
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
		const { listAdminPosts } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		return { allowed: true, posts: await listAdminPosts() };
	},
);

export const deletePostFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const slug =
			typeof data === "object" && data !== null && "slug" in data
				? (data as { slug?: unknown }).slug
				: data;
		if (
			typeof slug !== "string" ||
			!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug.trim().toLowerCase())
		) {
			throw new Error("无效的文章 slug");
		}
		return slug.trim().toLowerCase();
	})
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { deletePost } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		const result = await deletePost(ctx.data);
		if (!result) throw new Error("文章不存在或已被删除");
		return result;
	});
