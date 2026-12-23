import { createHash } from "node:crypto";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { generateCoverBuffer } from "#/features/media/cover.server";
import {
	isImageKitConfigured,
	uploadToImageKit,
} from "#/features/media/imagekit.server";
import {
	blogCoverFolder,
	IMAGEKIT_DIRS,
	imagekitUrl,
	normalizeImageKitPath,
} from "#/features/media/imagekit-paths";
import { getUsersByLogins } from "#/features/users/users.server";
import { PostStatus, PostVisibility } from "#/generated/prisma/client";
import {
	deletePost,
	getEditablePost,
	listAdminPosts,
	listPostsForUser,
	normalizeTags,
	type PostEditorInput,
	parseImportedMarkdown,
	publishPost,
} from "#/modules/blog/application/publish.service.server";
import {
	listPendingReviews,
	reviewPost,
	submitPostForReview,
} from "#/modules/blog/application/review.service.server";
import { createPostShareLink } from "#/modules/blog/application/share.service.server";
import {
	findPublishedPost,
	listPublishedPosts,
} from "#/modules/blog/infrastructure/post.repository.server";
import { searchPublicPosts } from "#/modules/blog/infrastructure/search.repository.server";
import { getHotSearchTerms } from "#/modules/blog/infrastructure/search-terms.repository.server";
import {
	BLOG_MCP_TOOLS,
	type BlogMcpToolInfo,
	getBlogMcpToolInfo,
	type McpPermission,
} from "#/modules/mcp/contracts/permissions";
import type { McpAuthContext } from "#/modules/mcp/infrastructure/tokens.server";
import { getPrisma } from "#/server/db/prisma.server";
import { executeWithIdempotency } from "#/server/mcp/idempotency.server";
import { assertHostAllowed } from "#/server/security/remote-network";
import { buildArticleWritingPrompt } from "./writing-guide";

const MAX_COVER_DATA_URL_LENGTH = 8 * 1024 * 1024;
const MAX_BASE64_UPLOAD_BYTES = 3 * 1024 * 1024;
const MAX_REMOTE_UPLOAD_BYTES = 50 * 1024 * 1024;
const ALLOWED_FOLDER_ROOTS = new Set<string>(Object.values(IMAGEKIT_DIRS));

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const slugSchema = z
	.string()
	.trim()
	.toLowerCase()
	.regex(SLUG_PATTERN, "slug 只能包含小写字母、数字和连字符")
	.describe("文章 slug，例如 my-first-post");

const dateSchema = z
	.string()
	.trim()
	.regex(DATE_PATTERN, "日期格式应为 YYYY-MM-DD")
	.describe("发布日期，格式 YYYY-MM-DD");

const idempotencyKeySchema = z
	.string()
	.trim()
	.min(8)
	.max(128)
	.optional()
	.describe(
		"幂等键（推荐写操作传入）：相同键 + 相同参数在 24 小时内重放首次结果；参数不同会报冲突；网络重试时复用同一个键",
	);

const tagsSchema = z
	.union([z.array(z.string()), z.string()])
	.describe("标签数组或逗号 / 空格分隔的字符串");

const visibilitySchema = z
	.enum(["public", "private"])
	.optional()
	.describe(
		"文章可见性：public 公开，private 仅站长与作者可见，默认保持原值 / public",
	);

const collaboratorsSchema = z
	.array(z.string())
	.optional()
	.describe("协作者 GitHub login 数组；只有作者/站长可维护");

function textResult(data: unknown) {
	return {
		content: [
			{
				type: "text" as const,
				text: JSON.stringify(data ?? null, null, 2),
			},
		],
	};
}

function errorResult(message: string) {
	return {
		content: [{ type: "text" as const, text: message }],
		isError: true,
	};
}

function decodeCoverDataUrl(value: unknown): Buffer | undefined {
	if (typeof value !== "string" || !value.trim()) return undefined;
	if (value.length > MAX_COVER_DATA_URL_LENGTH) {
		throw new Error("封面图片数据过大（最大 8MB）");
	}
	const match =
		/^data:image\/(?:webp|png|jpeg);base64,([A-Za-z0-9+/=]+)$/i.exec(value);
	if (!match) throw new Error("无效的封面图片数据 URL");
	const buffer = Buffer.from(match[1], "base64");
	if (buffer.length === 0) throw new Error("封面图片数据为空");
	return buffer;
}

function sanitizeFileName(input: string): string {
	const base = path.basename(input.trim());
	if (!base || base === "." || base === "..") {
		throw new Error("无效的文件名");
	}
	return base;
}

function normalizeUploadFolder(folder: string): string {
	const trimmed = folder.trim();
	if (!trimmed) throw new Error("folder 不能为空");
	const normalized = `/${normalizeImageKitPath(trimmed).replace(/\/+$/g, "")}`;
	if (normalized.includes("..")) {
		throw new Error("folder 不能包含 ..");
	}
	const root = normalized.split("/")[1];
	if (!ALLOWED_FOLDER_ROOTS.has(root)) {
		throw new Error(
			`folder 必须位于允许的 ImageKit 目录下：${Array.from(ALLOWED_FOLDER_ROOTS).join(" / ")}`,
		);
	}
	return normalized;
}

function mapPrismaStatus(status: PostStatus): string {
	if (status === PostStatus.PUBLISHED) return "published";
	if (status === PostStatus.PENDING_REVIEW) return "pending_review";
	if (status === PostStatus.ARCHIVED) return "archived";
	return "draft";
}

function mapVisibility(visibility: PostVisibility): "public" | "private" {
	return visibility === PostVisibility.PRIVATE ? "private" : "public";
}

function hasPermission(
	auth: McpAuthContext,
	permission: McpPermission,
): boolean {
	return auth.permissions.includes(permission);
}

function assertPermission(
	auth: McpAuthContext,
	permission: McpPermission,
): void {
	if (!hasPermission(auth, permission)) {
		throw new Error(`缺少 MCP 权限：${permission}`);
	}
}

function isOwnerAuth(auth: McpAuthContext): boolean {
	return auth.user.role === "owner";
}

async function resolveActorSiteUserId(auth: McpAuthContext): Promise<string> {
	if (auth.user.siteUserId) return auth.user.siteUserId;
	const prisma = getPrisma();
	const user = await prisma.user
		.findUnique({
			where: { githubId: auth.user.githubId },
			select: { id: true },
		})
		.catch(() => null);
	if (!user) {
		throw new Error("当前令牌未关联站点用户，请重新登录网站并申请令牌");
	}
	return user.id;
}

async function resolveCollaboratorIds(
	collaborators: string[] | undefined,
): Promise<string[] | undefined> {
	if (collaborators === undefined) return undefined;
	const logins = collaborators
		.map((item) => item.trim().toLowerCase())
		.filter(Boolean);
	if (logins.length === 0) return [];
	const users = await getUsersByLogins(logins);
	const found = new Set(users.map((user) => user.githubLogin.toLowerCase()));
	const missing = logins.filter((login) => !found.has(login));
	if (missing.length > 0) {
		throw new Error(
			`以下协作者 GitHub 用户不存在或未登录过站点：${missing.join(", ")}`,
		);
	}
	return users.map((user) => user.id);
}

function createToolRunner(auth: McpAuthContext) {
	return async function runTool(
		toolName: string,
		rawArgs: Record<string, unknown>,
		fn: () => Promise<unknown>,
	) {
		const info = getBlogMcpToolInfo(toolName);
		try {
			if (info?.supportsIdempotency) {
				const { idempotencyKey, ...args } = rawArgs;
				return await executeWithIdempotency({
					tokenId: auth.tokenId,
					toolName,
					idempotencyKey:
						typeof idempotencyKey === "string" ? idempotencyKey : undefined,
					args,
					run: async () => textResult(await fn()),
				});
			}
			return textResult(await fn());
		} catch (error) {
			return errorResult(
				error instanceof Error ? error.message : "tool execution failed",
			);
		}
	};
}

function toolConfig<T extends Record<string, z.ZodType>>(
	info: BlogMcpToolInfo,
	inputSchema: T,
) {
	return {
		title: info.title,
		description: `${info.description}（所需权限：${info.permission}）`,
		inputSchema,
		annotations: {
			readOnlyHint: Boolean(info.readOnly),
			destructiveHint: Boolean(info.destructive),
			idempotentHint: info.supportsIdempotency,
			openWorldHint: true,
		},
	};
}

async function loadAdminPostDetail(slug: string) {
	const prisma = getPrisma();
	const meta = await prisma.post.findUnique({
		where: { slug },
		include: {
			tags: { include: { tag: true } },
			collaborators: {
				orderBy: { sortOrder: "asc" },
				include: {
					user: {
						select: { githubLogin: true, name: true, avatarUrl: true },
					},
				},
			},
			versions: {
				orderBy: { createdAt: "desc" },
				take: 10,
				select: {
					version: true,
					markdownPath: true,
					note: true,
					createdAt: true,
				},
			},
		},
	});
	if (!meta) throw new Error(`文章不存在：${slug}`);
	const editable = await getEditablePost(slug);
	if (!editable) throw new Error(`文章不存在：${slug}`);
	const visibility = mapVisibility(meta.visibility);
	return {
		...editable,
		coverImage: editable.coverImage || undefined,
		coverImageUrl: editable.coverImage ? imagekitUrl(editable.coverImage) : "",
		visibility,
		status: mapPrismaStatus(meta.status),
		meta: {
			status: mapPrismaStatus(meta.status),
			visibility,
			viewCount: meta.viewCount,
			createdAt: meta.createdAt.toISOString(),
			updatedAt: meta.updatedAt.toISOString(),
			publishedAt: meta.publishedAt?.toISOString() ?? null,
			coverImagePath: meta.coverImagePath,
			markdownPath: meta.markdownPath,
			markdownVersion: meta.markdownVersion,
			contentHash: meta.contentHash,
			authorUserId: meta.authorUserId,
			submittedByUserId: meta.submittedByUserId,
			submittedAt: meta.submittedAt?.toISOString() ?? null,
			reviewNote: meta.reviewNote,
			reviewedByUserId: meta.reviewedByUserId,
			reviewedAt: meta.reviewedAt?.toISOString() ?? null,
			tags: meta.tags.map((item) => item.tag.slug),
			collaborators: meta.collaborators.map((row) => ({
				login: row.user.githubLogin,
				name: row.user.name,
				avatarUrl: row.user.avatarUrl,
				role:
					row.role === "AUTHOR"
						? ("author" as const)
						: ("collaborator" as const),
			})),
			versions: meta.versions.map((version) => ({
				version: version.version,
				markdownPath: version.markdownPath,
				note: version.note,
				createdAt: version.createdAt.toISOString(),
			})),
		},
	};
}

function filterPostItems(
	items: Array<{
		slug: string;
		title: string;
		description?: string;
		titleEn?: string;
		descriptionEn?: string;
		status: string;
		tags: string[];
		[key: string]: unknown;
	}>,
	args: {
		status: string;
		tag?: string;
		query?: string;
		limit: number;
		offset: number;
	},
) {
	const tagFilter = args.tag?.trim().toLowerCase();
	const keyword = args.query?.trim().toLowerCase();
	const filtered = items.filter((item) => {
		if (args.status !== "all" && item.status !== args.status) return false;
		if (tagFilter && !item.tags.includes(tagFilter)) return false;
		if (keyword) {
			const haystack = [
				item.slug,
				item.title,
				item.description ?? "",
				item.titleEn ?? "",
				item.descriptionEn ?? "",
				...item.tags,
			]
				.join(" ")
				.toLowerCase();
			if (!haystack.includes(keyword)) return false;
		}
		return true;
	});
	return {
		total: filtered.length,
		offset: args.offset,
		limit: args.limit,
		posts: filtered.slice(args.offset, args.offset + args.limit),
	};
}

function createBlogMcpServerInner(auth: McpAuthContext): McpServer {
	const server = new McpServer({
		name: "dam-blog",
		version: "1.1.0",
	});
	const runTool = createToolRunner(auth);
	const toolInfo = new Map(BLOG_MCP_TOOLS.map((tool) => [tool.name, tool]));
	const getInfo = (name: string): BlogMcpToolInfo => {
		const info = toolInfo.get(name);
		if (!info) throw new Error(`unknown tool: ${name}`);
		return info;
	};

	if (hasPermission(auth, "posts:read")) {
		server.registerTool(
			"list_posts",
			toolConfig(getInfo("list_posts"), {
				status: z
					.enum(["all", "draft", "pending_review", "published", "archived"])
					.optional()
					.describe("按状态筛选，默认 all；普通权限仅支持 published / all"),
				tag: z.string().optional().describe("按标签筛选（小写 slug）"),
				query: z
					.string()
					.optional()
					.describe("在标题 / slug / 摘要 / 标签中搜索关键字"),
				mine: z
					.boolean()
					.optional()
					.describe("mine=true 时返回自己的全部文章（需要 posts:read_own）"),
				limit: z.number().int().min(1).max(100).optional(),
				offset: z.number().int().min(0).optional(),
			}),
			async (args) =>
				runTool("list_posts", args as Record<string, unknown>, async () => {
					const status = args.status ?? "all";
					const limit = args.limit ?? 20;
					const offset = args.offset ?? 0;
					const filters = {
						status,
						tag: args.tag,
						query: args.query,
						limit,
						offset,
					};

					if (args.mine) {
						if (!hasPermission(auth, "posts:read_own")) {
							throw new Error("缺少 MCP 权限：posts:read_own");
						}
						const siteUserId = await resolveActorSiteUserId(auth);
						const items = await listPostsForUser(siteUserId);
						return {
							...filterPostItems(items as never, filters),
							scope: "mine",
						};
					}

					if (hasPermission(auth, "posts:read_draft")) {
						const items = await listAdminPosts();
						return {
							...filterPostItems(items as never, filters),
							scope: "admin",
						};
					}

					if (
						status === "draft" ||
						status === "pending_review" ||
						status === "archived"
					) {
						throw new Error("缺少 MCP 权限：posts:read_draft");
					}
					const metas = await listPublishedPosts();
					const items = metas.map(({ filePath: _filePath, ...rest }) => ({
						...rest,
						status: "published" as const,
					}));
					return {
						...filterPostItems(items as never, filters),
						scope: "published",
					};
				}),
		);

		server.registerTool(
			"get_post",
			toolConfig(getInfo("get_post"), { slug: slugSchema }),
			async ({ slug }) =>
				runTool("get_post", { slug }, async () => {
					if (hasPermission(auth, "posts:read_draft") || isOwnerAuth(auth)) {
						return loadAdminPostDetail(slug);
					}
					if (hasPermission(auth, "posts:read_own")) {
						const prisma = getPrisma();
						const siteUserId = await resolveActorSiteUserId(auth).catch(
							() => null,
						);
						if (siteUserId) {
							const record = await prisma.post.findUnique({
								where: { slug },
								select: { authorUserId: true },
							});
							if (record?.authorUserId === siteUserId) {
								return loadAdminPostDetail(slug);
							}
						}
					}
					const post = await findPublishedPost(slug);
					if (!post) throw new Error(`文章不存在或未发布：${slug}`);
					const { filePath: _filePath, ...safePost } = post;
					return {
						...safePost,
						status: "published",
						restricted: false,
						url: `/blog/${slug}`,
					};
				}),
		);

		server.registerTool(
			"search_posts",
			toolConfig(getInfo("search_posts"), {
				q: z
					.string()
					.max(80)
					.optional()
					.describe("搜索关键词（标题 / 摘要 / 正文）"),
				tag: z.string().max(80).optional().describe("按标签筛选"),
				collaborator: z
					.string()
					.max(80)
					.optional()
					.describe("按协作者 GitHub login 筛选"),
				limit: z.number().int().min(1).max(100).optional(),
				offset: z.number().int().min(0).optional(),
			}),
			async (args) =>
				runTool("search_posts", args as Record<string, unknown>, async () =>
					searchPublicPosts({
						q: args.q,
						tag: args.tag,
						collaborator: args.collaborator,
						limit: args.limit,
						offset: args.offset,
					}),
				),
		);

		server.registerTool(
			"get_hot_searches",
			toolConfig(getInfo("get_hot_searches"), {
				limit: z
					.number()
					.int()
					.min(1)
					.max(20)
					.optional()
					.describe("返回热词数量，默认 8"),
			}),
			async (args) =>
				runTool(
					"get_hot_searches",
					args as Record<string, unknown>,
					async () => ({
						terms: await getHotSearchTerms(args.limit ?? 8),
					}),
				),
		);

		server.registerTool(
			"get_writing_prompt",
			toolConfig(getInfo("get_writing_prompt"), {
				topic: z.string().max(300).optional().describe("本次文章主题（可选）"),
				date: z
					.string()
					.regex(/^\d{4}-\d{2}-\d{2}$/)
					.optional()
					.describe("发布日期 YYYY-MM-DD，默认今天"),
				slug: z
					.string()
					.max(120)
					.optional()
					.describe("建议的文章 slug（可选）"),
				project: z
					.string()
					.max(200)
					.optional()
					.describe(
						"文章所属项目/技术栈背景（可选；不传则按主题判断，不默认绑定 DAM）",
					),
			}),
			async (args) =>
				runTool(
					"get_writing_prompt",
					args as Record<string, unknown>,
					async () =>
						buildArticleWritingPrompt({
							topic: args.topic,
							date: args.date,
							slug: args.slug,
							project: args.project,
						}),
				),
		);

		server.registerTool(
			"create_post_share_link",
			toolConfig(getInfo("create_post_share_link"), {
				slug: slugSchema,
				maxUses: z
					.number()
					.int()
					.min(1)
					.max(100)
					.optional()
					.describe("最多允许的未登录访客数，默认 10"),
				expiresInDays: z
					.number()
					.int()
					.min(1)
					.max(30)
					.optional()
					.describe("有效期天数，默认 7"),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"create_post_share_link",
					args as Record<string, unknown>,
					async () => {
						const viewer = {
							signedIn: true,
							isOwner: isOwnerAuth(auth),
							userId: auth.user.githubId,
							login: auth.user.githubLogin,
							name: auth.user.name,
							email: auth.user.email,
							imageUrl: null,
						};
						const result = await createPostShareLink(args.slug, viewer, {
							maxUses: args.maxUses,
							expiresInDays: args.expiresInDays,
						});
						const baseUrl = (
							process.env.VITE_SITE_URL || "https://dam.luhanxin.com"
						).replace(/\/+$/, "");
						return {
							...result,
							url: `${baseUrl}${result.path}`,
						};
					},
				),
		);
	}

	if (hasPermission(auth, "posts:write")) {
		server.registerTool(
			"create_post",
			toolConfig(getInfo("create_post"), {
				slug: slugSchema,
				title: z.string().trim().min(1).max(200),
				titleEn: z.string().trim().max(200).optional(),
				description: z.string().trim().min(1).max(2000),
				descriptionEn: z.string().trim().max(2000).optional(),
				date: dateSchema,
				tags: tagsSchema.optional(),
				content: z.string().min(1).describe("Markdown 正文"),
				coverImage: z
					.string()
					.optional()
					.describe("已有封面路径或 URL；留空时首次公开发布会自动生成封面"),
				coverPrompt: z.string().max(1000).optional(),
				coverDataUrl: z
					.string()
					.optional()
					.describe("封面图片 data URL（webp/png/jpeg，base64）"),
				visibility: visibilitySchema,
				collaborators: collaboratorsSchema,
				status: z.enum(["draft", "pending_review", "published"]).optional(),
				overwrite: z.boolean().optional(),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool("create_post", args as Record<string, unknown>, async () => {
					const status = args.status ?? "draft";
					if (status === "published") {
						assertPermission(auth, "posts:publish");
					}
					const prisma = getPrisma();
					const existing = await prisma.post.findUnique({
						where: { slug: args.slug },
						select: { slug: true },
					});
					if (existing && !args.overwrite) {
						throw new Error(
							`文章已存在：${args.slug}（如需覆盖请传 overwrite=true，或使用 update_post）`,
						);
					}
					const coverBuffer = decodeCoverDataUrl(args.coverDataUrl);
					const actorUserId = await resolveActorSiteUserId(auth);
					const collaboratorUserIds = await resolveCollaboratorIds(
						args.collaborators,
					);
					const input: PostEditorInput = {
						slug: args.slug,
						title: args.title,
						titleEn: args.titleEn,
						description: args.description,
						descriptionEn: args.descriptionEn,
						date: args.date,
						tags: normalizeTags(args.tags ?? []),
						coverImage: args.coverImage,
						coverPrompt: args.coverPrompt,
						status,
						visibility: args.visibility,
						content: args.content,
					};
					return publishPost(input, {
						coverBuffer,
						actorUserId,
						collaboratorUserIds,
					});
				}),
		);

		server.registerTool(
			"update_post",
			toolConfig(getInfo("update_post"), {
				slug: slugSchema,
				title: z.string().trim().min(1).max(200).optional(),
				titleEn: z.string().trim().max(200).optional(),
				description: z.string().trim().min(1).max(2000).optional(),
				descriptionEn: z.string().trim().max(2000).optional(),
				date: dateSchema.optional(),
				tags: tagsSchema.optional(),
				content: z.string().min(1).optional(),
				coverImage: z.string().optional(),
				coverPrompt: z.string().max(1000).optional(),
				coverDataUrl: z.string().optional(),
				visibility: visibilitySchema,
				collaborators: collaboratorsSchema,
				status: z.enum(["draft", "pending_review", "published"]).optional(),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool("update_post", args as Record<string, unknown>, async () => {
					const existing = await getEditablePost(args.slug);
					if (!existing) throw new Error(`文章不存在：${args.slug}`);
					const actorUserId = await resolveActorSiteUserId(auth);
					const canEditAny =
						isOwnerAuth(auth) || hasPermission(auth, "posts:read_draft");
					if (!canEditAny && existing.authorUserId !== actorUserId) {
						throw new Error("只能编辑自己的文章");
					}
					const hasChanges = [
						args.title,
						args.titleEn,
						args.description,
						args.descriptionEn,
						args.date,
						args.tags,
						args.content,
						args.coverImage,
						args.coverPrompt,
						args.coverDataUrl,
						args.visibility,
						args.collaborators,
						args.status,
					].some((value) => value !== undefined);
					if (!hasChanges) {
						throw new Error("至少需要提供一个要更新的字段");
					}
					let targetStatus = args.status ?? existing.status;
					if (!canEditAny) {
						if (args.status === "published") {
							assertPermission(auth, "posts:publish");
						}
						if (
							existing.status === "published" &&
							args.status === undefined &&
							!hasPermission(auth, "posts:publish")
						) {
							targetStatus = "pending_review";
						}
					} else if (targetStatus === "published") {
						assertPermission(auth, "posts:publish");
					}
					const coverBuffer = decodeCoverDataUrl(args.coverDataUrl);
					const collaboratorUserIds = await resolveCollaboratorIds(
						args.collaborators,
					);
					const merged: PostEditorInput = {
						slug: existing.slug,
						title: args.title ?? existing.title,
						titleEn: args.titleEn ?? existing.titleEn,
						description: args.description ?? existing.description,
						descriptionEn: args.descriptionEn ?? existing.descriptionEn,
						date: args.date ?? existing.date,
						tags:
							args.tags !== undefined
								? normalizeTags(args.tags)
								: existing.tags,
						coverImage: args.coverImage ?? existing.coverImage,
						coverPrompt: args.coverPrompt ?? existing.coverPrompt,
						visibility: args.visibility ?? existing.visibility ?? "public",
						status: targetStatus,
						content: args.content ?? existing.content,
					};
					return publishPost(merged, {
						coverBuffer,
						actorUserId,
						collaboratorUserIds,
					});
				}),
		);

		server.registerTool(
			"publish_markdown",
			toolConfig(getInfo("publish_markdown"), {
				markdown: z
					.string()
					.min(1)
					.describe(
						"Markdown 原文（可含 YAML frontmatter，支持 visibility/collaborators）",
					),
				filename: z
					.string()
					.max(200)
					.optional()
					.describe("用于缺省标题 / slug 推导的文件名"),
				visibility: visibilitySchema,
				collaborators: collaboratorsSchema,
				status: z.enum(["draft", "pending_review", "published"]).optional(),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"publish_markdown",
					args as Record<string, unknown>,
					async () => {
						const status = args.status ?? "published";
						if (status === "published") {
							assertPermission(auth, "posts:publish");
						}
						const parsed = parseImportedMarkdown(args.markdown, args.filename);
						const actorUserId = await resolveActorSiteUserId(auth);
						const collaboratorUserIds = await resolveCollaboratorIds(
							args.collaborators,
						);
						return publishPost(
							{
								...parsed,
								status,
								visibility: args.visibility ?? parsed.visibility,
							},
							{ actorUserId, collaboratorUserIds },
						);
					},
				),
		);

		server.registerTool(
			"submit_for_review",
			toolConfig(getInfo("submit_for_review"), {
				slug: slugSchema,
				note: z.string().max(1000).optional().describe("给站长的提交说明"),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"submit_for_review",
					args as Record<string, unknown>,
					async () => {
						const actorUserId = await resolveActorSiteUserId(auth);
						const prisma = getPrisma();
						const record = await prisma.post.findUnique({
							where: { slug: args.slug },
							select: { authorUserId: true },
						});
						if (!record) throw new Error(`文章不存在：${args.slug}`);
						if (
							!isOwnerAuth(auth) &&
							!hasPermission(auth, "posts:read_draft") &&
							record.authorUserId !== actorUserId
						) {
							throw new Error("只能提交自己的文章");
						}
						return submitPostForReview({
							slug: args.slug,
							actorUserId,
							note: args.note,
						});
					},
				),
		);
	}

	if (hasPermission(auth, "posts:publish")) {
		server.registerTool(
			"publish_post",
			toolConfig(getInfo("publish_post"), {
				slug: slugSchema,
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool("publish_post", args as Record<string, unknown>, async () => {
					const existing = await getEditablePost(args.slug);
					if (!existing) throw new Error(`文章不存在：${args.slug}`);
					const actorUserId = await resolveActorSiteUserId(auth);
					return publishPost(
						{ ...existing, status: "published" },
						{ actorUserId },
					);
				}),
		);
	}

	if (hasPermission(auth, "posts:review")) {
		server.registerTool(
			"list_pending_reviews",
			toolConfig(getInfo("list_pending_reviews"), {}),
			async () =>
				runTool("list_pending_reviews", {}, async () => {
					const posts = await listPendingReviews();
					return { total: posts.length, posts };
				}),
		);

		server.registerTool(
			"review_post",
			toolConfig(getInfo("review_post"), {
				slug: slugSchema,
				action: z.enum(["approve", "reject"]),
				note: z.string().max(1000).optional().describe("审核意见 / 驳回原因"),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool("review_post", args as Record<string, unknown>, async () => {
					const reviewerUserId = await resolveActorSiteUserId(auth);
					return reviewPost({
						slug: args.slug,
						reviewerUserId,
						action: args.action,
						note: args.note,
					});
				}),
		);
	}

	if (
		hasPermission(auth, "posts:delete") ||
		hasPermission(auth, "posts:write")
	) {
		server.registerTool(
			"delete_post",
			toolConfig(getInfo("delete_post"), {
				slug: slugSchema,
				confirm: z
					.boolean()
					.describe("必须为 true，确认永久删除文章及其 ImageKit 文件"),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool("delete_post", args as Record<string, unknown>, async () => {
					if (!args.confirm) {
						throw new Error("删除不可恢复：请传 confirm=true 确认删除");
					}
					const prisma = getPrisma();
					const record = await prisma.post.findUnique({
						where: { slug: args.slug },
						select: {
							slug: true,
							authorUserId: true,
							status: true,
							visibility: true,
						},
					});
					if (!record) throw new Error(`文章不存在或已被删除：${args.slug}`);
					const canDeleteAny =
						isOwnerAuth(auth) || hasPermission(auth, "posts:delete");
					if (!canDeleteAny) {
						const actorUserId = await resolveActorSiteUserId(auth);
						if (record.authorUserId !== actorUserId) {
							throw new Error("只能删除自己的文章");
						}
						if (
							record.status === PostStatus.PUBLISHED &&
							record.visibility === PostVisibility.PUBLIC
						) {
							throw new Error("已公开文章需要 posts:delete 权限才能删除");
						}
					}
					const result = await deletePost(args.slug);
					if (!result) throw new Error(`文章不存在或已被删除：${args.slug}`);
					return result;
				}),
		);
	}

	if (hasPermission(auth, "media:write")) {
		server.registerTool(
			"generate_post_cover",
			toolConfig(getInfo("generate_post_cover"), {
				slug: slugSchema,
				title: z
					.string()
					.trim()
					.max(200)
					.optional()
					.describe("文章标题；已有文章时可省略，用于生成提示词与封面元数据"),
				description: z
					.string()
					.trim()
					.max(2000)
					.optional()
					.describe("文章摘要；已有文章时可省略"),
				tags: tagsSchema.optional(),
				content: z
					.string()
					.max(20_000)
					.optional()
					.describe("文章正文或摘录（用于生成更贴合主题的封面提示词）"),
				prompt: z
					.string()
					.trim()
					.max(1000)
					.optional()
					.describe(
						"自定义封面提示词；留空时沿用文章 coverPrompt，若仍为空则尝试 AI 生成提示词，失败降级本地提示词",
					),
				upload: z
					.boolean()
					.optional()
					.describe(
						"是否上传到 ImageKit 并登记 media_assets，默认 true；false 时返回 dataUrl 预览",
					),
				attachToPost: z
					.boolean()
					.optional()
					.describe(
						"是否把生成封面写回已有文章，默认 false；需要 posts:write，已发布文章还需要 posts:publish",
					),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"generate_post_cover",
					args as Record<string, unknown>,
					async () => {
						const slug = args.slug;
						const shouldUpload = args.upload !== false;
						if (args.attachToPost && !shouldUpload) {
							throw new Error("attachToPost 需要 upload=true");
						}

						const actorUserId = await resolveActorSiteUserId(auth).catch(
							() => null,
						);
						const rawExisting = await getEditablePost(slug);
						let existing: PostEditorInput | null = null;
						if (rawExisting) {
							const canReadAny =
								isOwnerAuth(auth) || hasPermission(auth, "posts:read_draft");
							const isOwnPost =
								Boolean(actorUserId) &&
								rawExisting.authorUserId === actorUserId;
							const canReadOwn =
								isOwnPost &&
								(hasPermission(auth, "posts:read_own") ||
									hasPermission(auth, "posts:write"));
							if (canReadAny || canReadOwn) existing = rawExisting;
						}

						let attachPlan: {
							editExisting: PostEditorInput;
							targetStatus: PostEditorInput["status"];
							actorUserId: string;
						} | null = null;
						if (args.attachToPost) {
							assertPermission(auth, "posts:write");
							if (!rawExisting) {
								throw new Error(`文章不存在：${slug}，无法 attachToPost`);
							}
							if (!actorUserId) {
								throw new Error("当前令牌未关联站点用户，无法修改文章");
							}
							const canEditAny =
								isOwnerAuth(auth) || hasPermission(auth, "posts:read_draft");
							if (!canEditAny && rawExisting.authorUserId !== actorUserId) {
								throw new Error("只能修改自己的文章");
							}
							let targetStatus = rawExisting.status;
							if (targetStatus === "published") {
								if (hasPermission(auth, "posts:publish")) {
									targetStatus = "published";
								} else if (canEditAny) {
									throw new Error("缺少 MCP 权限：posts:publish");
								} else {
									targetStatus = "pending_review";
								}
							}
							attachPlan = {
								editExisting: rawExisting,
								targetStatus,
								actorUserId,
							};
						}

						const title = args.title?.trim() || existing?.title;
						if (!title) {
							throw new Error(
								"文章不存在或未提供标题：请提供 title（建议同时提供 description / tags / content）",
							);
						}
						const description =
							args.description?.trim() || existing?.description || "";
						const tags =
							args.tags !== undefined
								? normalizeTags(args.tags)
								: (existing?.tags ?? []);
						const content = args.content ?? existing?.content ?? "";
						const prompt =
							args.prompt?.trim() || existing?.coverPrompt?.trim() || undefined;

						const generated = await generateCoverBuffer({
							slug,
							title,
							description,
							tags,
							prompt,
							content,
						});
						const base = {
							slug,
							title,
							source: generated.source,
							promptSource: generated.promptSource,
							prompt: generated.prompt,
							promptHash: generated.promptHash,
							mimeType: "image/webp",
							width: 1200,
							height: 630,
							size: generated.buffer.length,
						};

						if (!shouldUpload) {
							return {
								...base,
								uploaded: false,
								dataUrl: `data:image/webp;base64,${generated.buffer.toString("base64")}`,
							};
						}

						if (!isImageKitConfigured()) {
							throw new Error(
								"ImageKit 未配置：请设置 IMAGEKIT_PRIVATE_KEY 与 IMAGEKIT_URL_ENDPOINT",
							);
						}
						const bufferHash = createHash("sha256")
							.update(generated.buffer)
							.digest("hex")
							.slice(0, 12);
						const fileName = `${generated.promptHash}-${bufferHash}.webp`;
						const folder = blogCoverFolder(slug);
						const uploaded = await uploadToImageKit({
							file: generated.buffer,
							fileName,
							folder,
							tags: ["cover", slug],
							customMetadata: {
								title,
								category: "cover",
								slug,
								promptHash: generated.promptHash,
								source: generated.source,
							},
						});
						const coverPath = uploaded.filePath;
						const prisma = getPrisma();
						const asset = await prisma.mediaAsset.upsert({
							where: { path: coverPath },
							create: {
								fileId: uploaded.fileId,
								path: coverPath,
								kind: "cover",
								ownerType: "post",
								ownerId: slug,
								meta: {
									title,
									prompt: generated.prompt,
									promptSource: generated.promptSource,
									promptHash: generated.promptHash,
									source: generated.source,
									generatedBy: "mcp",
								},
							},
							update: {
								fileId: uploaded.fileId,
								kind: "cover",
								ownerType: "post",
								ownerId: slug,
								meta: {
									title,
									prompt: generated.prompt,
									promptSource: generated.promptSource,
									promptHash: generated.promptHash,
									source: generated.source,
									generatedBy: "mcp",
								},
							},
						});

						const result = {
							...base,
							uploaded: true,
							fileId: uploaded.fileId,
							path: coverPath,
							coverImage: coverPath,
							url: uploaded.url || imagekitUrl(coverPath),
							mediaAssetId: asset.id,
						};

						if (!attachPlan) {
							return {
								...result,
								nextSteps: {
									updateTool: "update_post",
									args: {
										slug,
										coverImage: coverPath,
										...(args.prompt ? { coverPrompt: args.prompt } : {}),
									},
								},
							};
						}
						const published = await publishPost(
							{
								...attachPlan.editExisting,
								coverImage: coverPath,
								coverPrompt:
									args.prompt?.trim() || attachPlan.editExisting.coverPrompt,
								status: attachPlan.targetStatus,
							},
							{ actorUserId: attachPlan.actorUserId },
						);
						return {
							...result,
							attached: true,
							post: published,
						};
					},
				),
		);

		server.registerTool(
			"upload_media",
			toolConfig(getInfo("upload_media"), {
				url: z.string().optional().describe("远程文件 URL（http/https）"),
				dataBase64: z
					.string()
					.optional()
					.describe(
						"base64 内容（可带 data:...;base64, 前缀，解码后最大 3MB，受平台请求体限制）",
					),
				folder: z
					.string()
					.describe(
						`ImageKit 目标目录，必须在 dam-* 目录下，如 /${IMAGEKIT_DIRS.blogContent}/<slug>`,
					),
				fileName: z
					.string()
					.optional()
					.describe("文件名；url 可省略，dataBase64 必填"),
				tags: z.array(z.string()).optional(),
				customMetadata: z.record(z.string(), z.string()).optional(),
				ownerType: z.enum(["post", "site", "project", "experience"]).optional(),
				ownerId: z.string().optional(),
				kind: z.string().optional().describe("media_assets.kind，默认 image"),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool("upload_media", args as Record<string, unknown>, async () => {
					if (!isImageKitConfigured()) {
						throw new Error(
							"ImageKit 未配置：请设置 IMAGEKIT_PRIVATE_KEY 与 IMAGEKIT_URL_ENDPOINT",
						);
					}
					const sources = [args.url, args.dataBase64].filter(
						(value): value is string =>
							typeof value === "string" && value.trim().length > 0,
					);
					if (sources.length !== 1) {
						throw new Error("url / dataBase64 必须且只能提供一个");
					}
					const folder = normalizeUploadFolder(args.folder);
					let buffer: Buffer;
					let fileName: string;

					if (args.url) {
						let parsedUrl: URL;
						try {
							parsedUrl = new URL(args.url);
						} catch {
							throw new Error("无效的 url");
						}
						if (!/^https?:$/i.test(parsedUrl.protocol)) {
							throw new Error("仅支持 http/https URL");
						}
						await assertHostAllowed(parsedUrl.hostname);
						const response = await fetch(parsedUrl, {
							signal: AbortSignal.timeout(30_000),
							redirect: "manual",
						});
						if (response.status >= 300 && response.status < 400) {
							throw new Error("不支持跟随重定向下载，请直接提供最终文件 URL");
						}
						if (!response.ok) {
							throw new Error(
								`下载失败：${response.status} ${response.statusText}`,
							);
						}
						const lengthHeader = response.headers.get("content-length");
						if (
							lengthHeader &&
							Number(lengthHeader) > MAX_REMOTE_UPLOAD_BYTES
						) {
							throw new Error("远程文件过大，最大支持 50MB");
						}
						buffer = Buffer.from(await response.arrayBuffer());
						if (buffer.length > MAX_REMOTE_UPLOAD_BYTES) {
							throw new Error("远程文件过大，最大支持 50MB");
						}
						let urlName = "";
						try {
							urlName = decodeURIComponent(path.basename(parsedUrl.pathname));
						} catch {
							urlName = path.basename(parsedUrl.pathname);
						}
						fileName = sanitizeFileName(
							args.fileName ||
								(urlName && urlName !== "/" ? urlName : "download.bin"),
						);
					} else {
						if (!args.fileName) {
							throw new Error("使用 dataBase64 时必须提供 fileName");
						}
						const raw = (args.dataBase64 ?? "").replace(
							/^data:[^;]+;base64,/i,
							"",
						);
						const cleaned = raw.replace(/\s+/g, "");
						buffer = Buffer.from(cleaned, "base64");
						if (buffer.length === 0) {
							throw new Error("base64 解码后内容为空");
						}
						if (buffer.length > MAX_BASE64_UPLOAD_BYTES) {
							throw new Error("base64 文件过大，解码后最大支持 3MB");
						}
						fileName = sanitizeFileName(args.fileName);
					}

					const uploaded = await uploadToImageKit({
						file: buffer,
						fileName,
						folder,
						tags: args.tags,
						customMetadata: args.customMetadata,
					});

					let mediaAssetId: string | undefined;
					if (args.ownerType && args.ownerId) {
						const prisma = getPrisma();
						const kind = args.kind?.trim() || "image";
						const meta = {
							description: args.customMetadata?.description ?? "",
							tags: args.tags ?? [],
							...args.customMetadata,
						};
						const asset = await prisma.mediaAsset.upsert({
							where: { path: uploaded.filePath },
							create: {
								fileId: uploaded.fileId,
								path: uploaded.filePath,
								kind,
								ownerType: args.ownerType,
								ownerId: args.ownerId,
								meta,
							},
							update: {
								fileId: uploaded.fileId,
								kind,
								ownerType: args.ownerType,
								ownerId: args.ownerId,
								meta,
							},
						});
						mediaAssetId = asset.id;
					}

					return {
						...uploaded,
						size: buffer.length,
						folder,
						...(mediaAssetId ? { mediaAssetId } : {}),
					};
				}),
		);
	}

	return server;
}

export function createBlogMcpServer(auth: McpAuthContext): McpServer {
	return createBlogMcpServerInner(auth);
}
