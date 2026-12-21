import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
	deletePost,
	getEditablePost,
	normalizeTags,
	type PostEditorInput,
	parseImportedMarkdown,
	publishPost,
} from "#/features/blog/publish.server";
import {
	findPublishedPost,
	listPublishedPosts,
} from "#/features/blog/repository";
import {
	isImageKitConfigured,
	uploadToImageKit,
} from "#/features/media/imagekit.server";
import {
	IMAGEKIT_DIRS,
	imagekitUrl,
	normalizeImageKitPath,
} from "#/features/media/imagekit-paths";
import { assertHostAllowed } from "#/features/projects/shared/remote-network";
import { PostStatus } from "#/generated/prisma/client";
import { getPrisma } from "#/lib/prisma.server";
import { executeWithIdempotency } from "./idempotency.server";
import {
	BLOG_MCP_TOOLS,
	type BlogMcpToolInfo,
	getBlogMcpToolInfo,
	type McpPermission,
} from "./permissions";
import type { McpAuthContext } from "./tokens.server";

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

function mapPrismaStatus(
	status: PostStatus,
): "draft" | "published" | "archived" {
	if (status === PostStatus.PUBLISHED) return "published";
	if (status === PostStatus.ARCHIVED) return "archived";
	return "draft";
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

/** 根据令牌有效权限注册工具（tools/list 只返回该令牌可用的工具） */
export function createBlogMcpServer(auth: McpAuthContext): McpServer {
	const server = new McpServer({
		name: "dam-blog",
		version: "1.0.0",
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
					.enum(["all", "draft", "published", "archived"])
					.optional()
					.describe("按状态筛选，默认 all；普通权限仅支持 published / all"),
				tag: z.string().optional().describe("按标签筛选（小写 slug）"),
				query: z
					.string()
					.optional()
					.describe("在标题 / slug / 摘要 / 标签中搜索关键字"),
				limit: z.number().int().min(1).max(100).optional(),
				offset: z.number().int().min(0).optional(),
			}),
			async (args) =>
				runTool("list_posts", args as Record<string, unknown>, async () => {
					const status = args.status ?? "all";
					const tagFilter = args.tag?.trim().toLowerCase();
					const keyword = args.query?.trim().toLowerCase();
					const limit = args.limit ?? 20;
					const offset = args.offset ?? 0;

					if (!hasPermission(auth, "posts:read_draft")) {
						if (status === "draft" || status === "archived") {
							throw new Error("缺少 MCP 权限：posts:read_draft");
						}
						const metas = await listPublishedPosts();
						const items = metas
							.map(({ filePath: _filePath, ...rest }) => ({
								...rest,
								status: "published" as const,
							}))
							.filter((item) => {
								if (status === "published" && item.status !== "published") {
									return false;
								}
								if (tagFilter && !item.tags.includes(tagFilter)) return false;
								if (keyword) {
									const haystack = [
										item.slug,
										item.title,
										item.titleEn ?? "",
										item.description,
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
							total: items.length,
							offset,
							limit,
							scope: "published",
							posts: items.slice(offset, offset + limit),
						};
					}

					const prisma = getPrisma();
					const posts = await prisma.post.findMany({
						orderBy: [{ updatedAt: "desc" }],
						include: {
							translations: true,
							tags: { include: { tag: true } },
						},
					});
					const items = posts
						.map((post) => {
							const en = post.translations.find((t) => t.locale === "en");
							return {
								slug: post.slug,
								title: post.title,
								titleEn: en?.title || undefined,
								description: post.description,
								descriptionEn: en?.description || undefined,
								status: mapPrismaStatus(post.status),
								date: post.publishedDate.toISOString().slice(0, 10),
								updatedAt: post.updatedAt.toISOString(),
								coverImage: post.coverImagePath
									? imagekitUrl(post.coverImagePath)
									: "",
								viewCount: post.viewCount,
								tags: post.tags.map((item) => item.tag.slug),
							};
						})
						.filter((item) => {
							if (status !== "all" && item.status !== status) return false;
							if (tagFilter && !item.tags.includes(tagFilter)) return false;
							if (keyword) {
								const haystack = [
									item.slug,
									item.title,
									item.description,
									...item.tags,
								]
									.join(" ")
									.toLowerCase();
								if (!haystack.includes(keyword)) return false;
							}
							return true;
						});
					return {
						total: items.length,
						offset,
						limit,
						scope: "admin",
						posts: items.slice(offset, offset + limit),
					};
				}),
		);

		server.registerTool(
			"get_post",
			toolConfig(getInfo("get_post"), { slug: slugSchema }),
			async ({ slug }) =>
				runTool("get_post", { slug }, async () => {
					if (!hasPermission(auth, "posts:read_draft")) {
						const post = await findPublishedPost(slug);
						if (!post) throw new Error(`文章不存在或未发布：${slug}`);
						const { filePath: _filePath, ...safePost } = post;
						return {
							...safePost,
							status: "published",
							restricted: false,
							url: `/blog/${slug}`,
						};
					}

					const prisma = getPrisma();
					const meta = await prisma.post.findUnique({
						where: { slug },
						include: {
							tags: { include: { tag: true } },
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
					return {
						...editable,
						coverImage: editable.coverImage || undefined,
						coverImageUrl: editable.coverImage
							? imagekitUrl(editable.coverImage)
							: "",
						meta: {
							status: mapPrismaStatus(meta.status),
							viewCount: meta.viewCount,
							createdAt: meta.createdAt.toISOString(),
							updatedAt: meta.updatedAt.toISOString(),
							publishedAt: meta.publishedAt?.toISOString() ?? null,
							coverImagePath: meta.coverImagePath,
							markdownPath: meta.markdownPath,
							markdownVersion: meta.markdownVersion,
							contentHash: meta.contentHash,
							tags: meta.tags.map((item) => item.tag.slug),
							versions: meta.versions.map((version) => ({
								version: version.version,
								markdownPath: version.markdownPath,
								note: version.note,
								createdAt: version.createdAt.toISOString(),
							})),
						},
					};
				}),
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
					.describe("已有封面路径或 URL；留空时首次发布会自动生成封面"),
				coverPrompt: z.string().max(1000).optional(),
				coverDataUrl: z
					.string()
					.optional()
					.describe("封面图片 data URL（webp/png/jpeg，base64）"),
				status: z.enum(["draft", "published"]).optional(),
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
						content: args.content,
					};
					return publishPost(input, { coverBuffer });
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
				status: z.enum(["draft", "published"]).optional(),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool("update_post", args as Record<string, unknown>, async () => {
					const existing = await getEditablePost(args.slug);
					if (!existing) throw new Error(`文章不存在：${args.slug}`);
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
						args.status,
					].some((value) => value !== undefined);
					if (!hasChanges) {
						throw new Error("至少需要提供一个要更新的字段");
					}
					const targetStatus = args.status ?? existing.status;
					if (targetStatus === "published") {
						assertPermission(auth, "posts:publish");
					}
					const coverBuffer = decodeCoverDataUrl(args.coverDataUrl);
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
						status: targetStatus,
						content: args.content ?? existing.content,
					};
					return publishPost(merged, { coverBuffer });
				}),
		);

		server.registerTool(
			"publish_markdown",
			toolConfig(getInfo("publish_markdown"), {
				markdown: z
					.string()
					.min(1)
					.describe("Markdown 原文（可含 YAML frontmatter）"),
				filename: z
					.string()
					.max(200)
					.optional()
					.describe("用于缺省标题 / slug 推导的文件名"),
				status: z.enum(["draft", "published"]).optional(),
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
						return publishPost({ ...parsed, status });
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
					return publishPost({ ...existing, status: "published" });
				}),
		);
	}

	if (hasPermission(auth, "posts:delete")) {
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
					const result = await deletePost(args.slug);
					if (!result) throw new Error(`文章不存在或已被删除：${args.slug}`);
					return result;
				}),
		);
	}

	if (hasPermission(auth, "media:write")) {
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
