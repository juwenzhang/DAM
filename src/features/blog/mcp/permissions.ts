/**
 * Blog MCP 权限与工具元数据（前后端共用，禁止引入服务端依赖）。
 *
 * 权限分级：
 * - OWNER：站长（GitHub login 命中站点所有者配置）拥有全部权限；
 * - STANDARD：其他已登录访客默认只有 posts:read（读取已发布文章），
 *   可在 mcp_users.permissions 中按需追加授权，或在申请令牌时收窄 scopes。
 */

export const MCP_PERMISSIONS = [
	"posts:read",
	"posts:read_draft",
	"posts:write",
	"posts:publish",
	"posts:delete",
	"media:write",
] as const;

export type McpPermission = (typeof MCP_PERMISSIONS)[number];

export type McpRoleName = "owner" | "standard";

export const OWNER_PERMISSIONS: readonly McpPermission[] = MCP_PERMISSIONS;

export const STANDARD_PERMISSIONS: readonly McpPermission[] = ["posts:read"];

export interface McpPermissionMeta {
	key: McpPermission;
	label: string;
	labelEn: string;
	description: string;
	descriptionEn: string;
}

export const MCP_PERMISSION_META: Record<McpPermission, McpPermissionMeta> = {
	"posts:read": {
		key: "posts:read",
		label: "读取已发布文章",
		labelEn: "Read published posts",
		description: "列出并读取已发布文章的元数据与正文（HTML / TOC）。",
		descriptionEn:
			"List and read published post metadata and content (HTML / TOC).",
	},
	"posts:read_draft": {
		key: "posts:read_draft",
		label: "查看草稿与后台列表",
		labelEn: "Read drafts and admin metadata",
		description: "查看草稿、内部路径、版本记录等未发布内容。",
		descriptionEn:
			"View drafts, internal storage paths and version metadata of unpublished posts.",
	},
	"posts:write": {
		key: "posts:write",
		label: "创建 / 编辑文章",
		labelEn: "Create and edit posts",
		description: "新建、更新草稿以及导入 Markdown。",
		descriptionEn: "Create and update drafts, and import Markdown.",
	},
	"posts:publish": {
		key: "posts:publish",
		label: "发布文章",
		labelEn: "Publish posts",
		description: "把文章发布到博客（上传封面与 Markdown、刷新缓存）。",
		descriptionEn:
			"Publish posts to the blog (upload cover and Markdown, refresh caches).",
	},
	"posts:delete": {
		key: "posts:delete",
		label: "删除文章",
		labelEn: "Delete posts",
		description: "永久删除文章及其 ImageKit 文件与读模型。",
		descriptionEn:
			"Permanently delete posts together with their ImageKit files and read models.",
	},
	"media:write": {
		key: "media:write",
		label: "上传媒体",
		labelEn: "Upload media",
		description: "向 ImageKit 的 dam-* 目录上传图片 / 文件。",
		descriptionEn: "Upload images and files into ImageKit dam-* folders.",
	},
};

export interface BlogMcpToolInfo {
	name: string;
	title: string;
	titleEn: string;
	description: string;
	descriptionEn: string;
	/** 调用该工具所需的最小权限 */
	permission: McpPermission;
	readOnly?: boolean;
	destructive?: boolean;
	/** 支持通过 arguments.idempotencyKey 做幂等重放 */
	supportsIdempotency: boolean;
}

export const BLOG_MCP_TOOLS: BlogMcpToolInfo[] = [
	{
		name: "list_posts",
		title: "文章列表",
		titleEn: "List posts",
		description:
			"列出博客文章，支持按状态、标签、关键字搜索与分页。普通权限只能看到已发布文章；拥有 posts:read_draft 的站长可查看草稿与后台字段。",
		descriptionEn:
			"List blog posts with status, tag, keyword and pagination filters. Standard tokens only see published posts; tokens with posts:read_draft can also see drafts and admin fields.",
		permission: "posts:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "get_post",
		title: "获取文章详情",
		titleEn: "Get post",
		description:
			"按 slug 获取文章详情。普通权限仅能读取已发布文章（HTML 与 TOC）；拥有 posts:read_draft 时可拿到 Markdown 原文与完整后台元数据。",
		descriptionEn:
			"Get a post by slug. Standard tokens can only read published posts (HTML and TOC); tokens with posts:read_draft receive editable Markdown and full admin metadata.",
		permission: "posts:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "create_post",
		title: "新建文章",
		titleEn: "Create post",
		description:
			"新建文章（默认草稿）。传 status=published 还需要 posts:publish 权限。已存在同名 slug 时默认报错，可传 overwrite=true 覆盖。",
		descriptionEn:
			"Create a post (draft by default). status=published additionally requires posts:publish. Fails when the slug exists unless overwrite=true.",
		permission: "posts:write",
		supportsIdempotency: true,
	},
	{
		name: "update_post",
		title: "更新文章",
		titleEn: "Update post",
		description:
			"按 slug 更新文章的指定字段，未传字段保留原值。目标状态为 published 时需要 posts:publish 权限。",
		descriptionEn:
			"Update selected fields of a post by slug; omitted fields keep their current values. Targeting status=published requires posts:publish.",
		permission: "posts:write",
		supportsIdempotency: true,
	},
	{
		name: "publish_post",
		title: "发布文章",
		titleEn: "Publish post",
		description:
			"把指定 slug 的最新内容发布到博客（自动生成/上传封面、上传 Markdown、写 PG / Mongo / Redis）。",
		descriptionEn:
			"Publish the latest content of a post (auto cover generation/upload, Markdown upload, PG / Mongo / Redis sync).",
		permission: "posts:publish",
		supportsIdempotency: true,
	},
	{
		name: "delete_post",
		title: "删除文章",
		titleEn: "Delete post",
		description:
			"永久删除文章及其 PostgreSQL 记录、媒体资产、MongoDB 读模型、Redis 缓存与 ImageKit 文件。必须显式传 confirm=true。",
		descriptionEn:
			"Permanently delete a post with its PostgreSQL records, media assets, MongoDB read model, Redis cache entries and ImageKit files. confirm=true is required.",
		permission: "posts:delete",
		destructive: true,
		supportsIdempotency: true,
	},
	{
		name: "publish_markdown",
		title: "导入 / 发布 Markdown",
		titleEn: "Publish Markdown",
		description:
			"解析 Markdown（frontmatter + 正文）并保存或发布文章，对应 `pnpm blog:publish` 工作流。默认 status=published（需要 posts:publish），可传 status=draft。",
		descriptionEn:
			"Parse Markdown (frontmatter + body) and save or publish a post — the MCP equivalent of `pnpm blog:publish`. Defaults to status=published (requires posts:publish); pass status=draft to save a draft.",
		permission: "posts:write",
		supportsIdempotency: true,
	},
	{
		name: "upload_media",
		title: "上传媒体到 ImageKit",
		titleEn: "Upload media",
		description:
			"通过远程 URL 或 base64 向 ImageKit 的 dam-* 目录上传图片 / 文件，返回 fileId、路径与 CDN URL；可附带 tags、customMetadata 并登记 media_assets。",
		descriptionEn:
			"Upload an image/file to an ImageKit dam-* folder from a remote URL or base64, returning fileId, path and CDN URL. Supports tags, customMetadata and optional media_assets registration.",
		permission: "media:write",
		supportsIdempotency: true,
	},
];

export function getBlogMcpToolInfo(name: string): BlogMcpToolInfo | undefined {
	return BLOG_MCP_TOOLS.find((tool) => tool.name === name);
}

const PERMISSION_SET = new Set<string>(MCP_PERMISSIONS);

/** 把数据库 Json 字段解析成合法权限数组（忽略未知值） */
export function normalizePermissionList(value: unknown): McpPermission[] {
	if (!Array.isArray(value)) return [];
	const result: McpPermission[] = [];
	for (const item of value) {
		if (typeof item !== "string") continue;
		const trimmed = item.trim();
		if (
			PERMISSION_SET.has(trimmed) &&
			!result.includes(trimmed as McpPermission)
		) {
			result.push(trimmed as McpPermission);
		}
	}
	return result;
}

/** 账号权限：OWNER 恒为全部权限；STANDARD 默认权限 + 数据库追加授权 */
export function resolveUserPermissions(input: {
	role: McpRoleName;
	permissions?: unknown;
}): McpPermission[] {
	if (input.role === "owner") return [...OWNER_PERMISSIONS];
	const granted = new Set<McpPermission>([
		...STANDARD_PERMISSIONS,
		...normalizePermissionList(input.permissions),
	]);
	return MCP_PERMISSIONS.filter((permission) => granted.has(permission));
}

/** 令牌权限：scopes 为空表示继承账号权限；非空时为账号权限与令牌 scopes 的交集 */
export function resolveTokenPermissions(
	userPermissions: readonly McpPermission[],
	rawScopes: unknown,
): McpPermission[] {
	const scopes = normalizePermissionList(rawScopes);
	if (scopes.length === 0) return [...userPermissions];
	const scopeSet = new Set(scopes);
	return userPermissions.filter((permission) => scopeSet.has(permission));
}
