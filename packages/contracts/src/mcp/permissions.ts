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
	"posts:read_own",
	"posts:read_draft",
	"posts:write",
	"posts:publish",
	"posts:review",
	"posts:delete",
	"media:write",
	"annual:read",
	"annual:read_draft",
	"annual:write",
	"annual:publish",
	"annual:delete",
	"resume:read",
	"resume:write",
	"resume:export",
	"announcements:read",
	"announcements:write",
	"announcements:send",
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
	"posts:read_own": {
		key: "posts:read_own",
		label: "读取自己的草稿与私有文章",
		labelEn: "Read own drafts and private posts",
		description: "查看自己作为作者/协作者的文章（含草稿、待审核、私有）。",
		descriptionEn:
			"View own posts as author/collaborator (drafts, pending review, private).",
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
	"posts:review": {
		key: "posts:review",
		label: "审核文章",
		labelEn: "Review posts",
		description: "查看待审核列表，通过或驳回作者提交的文章。",
		descriptionEn:
			"List pending submissions and approve or reject posts submitted by authors.",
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
	"annual:read": {
		key: "annual:read",
		label: "读取已发布年度总结",
		labelEn: "Read published annual reports",
		description: "列出并读取已发布的公开年度总结。",
		descriptionEn: "List and read published public annual reports.",
	},
	"annual:read_draft": {
		key: "annual:read_draft",
		label: "查看年度总结草稿与私密板块",
		labelEn: "Read annual drafts and private sections",
		description: "查看草稿、未发布年度总结以及标记为私密的板块。",
		descriptionEn:
			"View drafts, unpublished annual reports and private sections.",
	},
	"annual:write": {
		key: "annual:write",
		label: "创建 / 编辑年度总结",
		labelEn: "Create and edit annual reports",
		description: "创建年度总结、更新基础信息与板块内容。",
		descriptionEn: "Create annual reports and update metadata or sections.",
	},
	"annual:publish": {
		key: "annual:publish",
		label: "发布年度总结",
		labelEn: "Publish annual reports",
		description: "把年度总结发布到 /blog/annual 供访客查看。",
		descriptionEn: "Publish annual reports to /blog/annual for visitors.",
	},
	"annual:delete": {
		key: "annual:delete",
		label: "删除年度总结",
		labelEn: "Delete annual reports",
		description: "永久删除某一年度的年度总结及其全部板块。",
		descriptionEn: "Permanently delete an annual report and all its sections.",
	},
	"resume:read": {
		key: "resume:read",
		label: "读取简历草稿与写作 SOP",
		labelEn: "Read resume draft and writing SOP",
		description:
			"读取当前登录用户的服务端简历草稿、ATS 检查与校招/社招写作指南。",
		descriptionEn:
			"Read your signed-in resume draft, ATS check, and campus/experienced writing guides.",
	},
	"resume:write": {
		key: "resume:write",
		label: "编辑简历草稿",
		labelEn: "Edit resume draft",
		description: "整体写入或按板块修改当前登录用户的服务端简历草稿。",
		descriptionEn:
			"Write the full draft or patch a single section of your signed-in resume draft.",
	},
	"resume:export": {
		key: "resume:export",
		label: "导出简历",
		labelEn: "Export resume",
		description:
			"导出 ATS 纯文本、Markdown、JSON 或可打印 HTML 简历（PDF 请用网页打印）。",
		descriptionEn:
			"Export ATS plain text, Markdown, JSON or printable HTML (use browser print for PDF).",
	},
	"announcements:read": {
		key: "announcements:read",
		label: "读取通知消息",
		labelEn: "Read announcements",
		description: "查看公告草稿、发送状态、预览与收件人记录（仅站长默认拥有）。",
		descriptionEn:
			"View announcement drafts, delivery status, previews and recipient records (owner by default).",
	},
	"announcements:write": {
		key: "announcements:write",
		label: "管理通知消息",
		labelEn: "Manage announcements",
		description: "创建、编辑、取消或删除公告与上线通知草稿。",
		descriptionEn:
			"Create, edit, cancel or delete announcement and release notification drafts.",
	},
	"announcements:send": {
		key: "announcements:send",
		label: "发送通知消息",
		labelEn: "Send announcements",
		description:
			"向注册用户批量发送站内通知与邮件公告（或按 scheduledAt 定时发送）。",
		descriptionEn:
			"Send announcements to registered users via in-app notifications and email, or schedule them with scheduledAt.",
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
			"列出博客文章，支持按状态、标签、关键字搜索与分页；mine=true 时（需要 posts:read_own）返回自己的全部文章。普通权限只能看到已发布公开文章；拥有 posts:read_draft 的站长可查看草稿、待审核与后台字段。",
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
		name: "search_posts",
		title: "搜索文章",
		titleEn: "Search posts",
		description:
			"搜索已发布公开文章：支持关键词（标题 / 摘要 / 正文）、标签、协作者组合筛选，结果按匹配度相关度排序并返回搜索热词。",
		descriptionEn:
			"Search published public posts by keyword (title / summary / content), tag and collaborator, ranked by relevance, together with hot search terms.",
		permission: "posts:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "get_hot_searches",
		title: "搜索热词",
		titleEn: "Hot searches",
		description: "读取当前站点搜索热词排行（PostgreSQL 聚合 + Redis 短缓存）。",
		descriptionEn:
			"Read current hot search terms (PostgreSQL aggregation with short Redis cache).",
		permission: "posts:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "get_writing_prompt",
		title: "文章写作提示词",
		titleEn: "Article writing prompt",
		description:
			"获取技术博客文章写作规范提示词（不绑定具体项目，可传入项目背景与风格 style）：blog=读者友好博客（问题叙事、人话解释、只做方案对比与结论、少表格、精选代码），deep=深度复盘（STAR / Context 四问 / 多方案对比 / 原理与结论，不写行动建议与清单，默认）。均包含 frontmatter、真实代码、验证、发布与分享工作流。",
		descriptionEn:
			"Get the technical blog article writing guide prompt (project-agnostic, optional project context and style): blog=reader-friendly narrative blog (fewer tables, plain-language explanations, focused code), deep=deep retrospective (STAR / Context four questions / option comparisons / SOP, default). Both include frontmatter, real code, verification, and publish/share workflow.",
		permission: "posts:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "create_post_share_link",
		title: "获取文章分享链接",
		titleEn: "Create post share link",
		description:
			"为已发布公开文章生成限时分享链接（默认 10 位未登录访客、7 天有效，可按访客 Cookie 去重，忽略爬虫与预取），返回 path / url / 剩余次数 / 过期时间。",
		descriptionEn:
			"Create an expiring share link for a published public post (default 10 signed-out visitors, 7 days; deduplicated per visitor cookie, ignoring crawlers/prefetch). Returns path / url / remaining uses / expiry.",
		permission: "posts:read",
		supportsIdempotency: true,
	},
	{
		name: "create_post",
		title: "新建文章",
		titleEn: "Create post",
		description:
			"新建文章（默认草稿）。传 status=published 需要 posts:publish 权限，非站长作者请使用 submit_for_review；支持 visibility=public/private 与 collaborators（GitHub login 数组）。已存在同名 slug 时默认报错，可传 overwrite=true 覆盖。",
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
			"按 slug 更新文章的指定字段，未传字段保留原值。非站长只能编辑自己的文章；目标状态为 published 需要 posts:publish，已发布文章的作者修改会进入待审核；支持 visibility 与 collaborators。",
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
			"把指定 slug 的最新内容发布到博客（自动生成/上传封面、上传 Markdown、写 PG / Mongo / Redis）；需要 posts:publish 权限。",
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
			"解析 Markdown（frontmatter + 正文，支持 visibility/collaborators）并保存、提交审核或发布文章。站长默认发布；非站长作者请使用 status=draft 或 pending_review，再通过 submit_for_review 提交审核。",
		descriptionEn:
			"Parse Markdown (frontmatter + body) and save or publish a post — the MCP equivalent of `pnpm blog:publish`. Defaults to status=published (requires posts:publish); pass status=draft to save a draft.",
		permission: "posts:write",
		supportsIdempotency: true,
	},
	{
		name: "submit_for_review",
		title: "提交文章审核",
		titleEn: "Submit for review",
		description:
			"把草稿或修改提交给站长审核（status=pending_review），待审核内容不上传公开 CDN；提交后通知站长审核。",
		descriptionEn:
			"Submit a draft or revision to the site owner for review (status=pending_review). Pending content is never uploaded to public CDN; the owner is notified.",
		permission: "posts:write",
		supportsIdempotency: true,
	},
	{
		name: "list_pending_reviews",
		title: "待审核文章列表",
		titleEn: "List pending reviews",
		description: "列出当前处于待审核状态的文章（仅站长 / posts:review 权限）。",
		descriptionEn:
			"List posts currently pending review (owner or posts:review permission only).",
		permission: "posts:review",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "review_post",
		title: "审核文章",
		titleEn: "Review post",
		description:
			"审核待审核文章：approve 通过并发布，reject 驳回并记录审核意见；结果会通知作者（仅站长 / posts:review 权限）。",
		descriptionEn:
			"Review a pending post: approve publishes it, reject returns it to draft with a note; the author is notified (owner or posts:review permission only).",
		permission: "posts:review",
		supportsIdempotency: true,
	},
	{
		name: "generate_post_cover",
		title: "生成文章封面",
		titleEn: "Generate post cover",
		description:
			"为文章生成 1200×630 WebP 封面：自动沿用已有文章的标题 / 摘要 / 标签 / 正文 / coverPrompt（也可显式覆盖），优先调用 AI 提示词与 imglink 生成，失败时降级为本地封面；默认上传到 ImageKit /dam-blog-covers/<slug> 并登记 media_assets，返回 coverImage 路径与 CDN URL。传 upload=false 可只返回 dataUrl 预览；传 attachToPost=true 可直接写回已有文章封面（需要 posts:write，已发布文章还需要 posts:publish）。",
		descriptionEn:
			"Generate a 1200x630 WebP cover for a post, reusing the existing post title / description / tags / content / coverPrompt unless overridden. Uses AI prompt + imglink with a local fallback, uploads to ImageKit /dam-blog-covers/<slug> and registers media_assets by default, returning coverImage path and CDN URL. Set upload=false for a preview dataUrl, or attachToPost=true to write the cover back to an existing post (requires posts:write; published posts also require posts:publish).",
		permission: "media:write",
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

/** 年度总结 MCP 工具元数据（与博客工具共用元数据结构） */
export type AnnualMcpToolInfo = BlogMcpToolInfo;

export const ANNUAL_MCP_TOOLS: AnnualMcpToolInfo[] = [
	{
		name: "list_annual_reports",
		title: "年度总结列表",
		titleEn: "List annual reports",
		description:
			"列出年度总结，默认只返回已发布公开报告；includeDrafts=true 需要 annual:read_draft。",
		descriptionEn:
			"List annual reports. Returns published public reports by default; includeDrafts=true requires annual:read_draft.",
		permission: "annual:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "get_annual_report",
		title: "年度总结详情",
		titleEn: "Get annual report",
		description:
			"按 year 获取年度总结详情（含板块 Markdown 原文与结构化条目）；草稿与私密板块需要 annual:read_draft。",
		descriptionEn:
			"Get an annual report by year, including section markdown and structured items. Drafts and private sections require annual:read_draft.",
		permission: "annual:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "create_annual_report",
		title: "创建年度总结",
		titleEn: "Create annual report",
		description:
			"创建指定年份的年度总结草稿，可同时写入基础信息、关键词与板块列表（sections）。年份已存在时会报错。",
		descriptionEn:
			"Create a draft annual report for a year with metadata, keywords and optional sections. Errors if the year already exists.",
		permission: "annual:write",
		supportsIdempotency: true,
	},
	{
		name: "update_annual_report",
		title: "更新年度总结",
		titleEn: "Update annual report",
		description:
			"更新指定年份年度总结的标题、摘要、关键词、封面、可见性；传 sections 时会整体替换全部板块。",
		descriptionEn:
			"Update title, summary, keywords, cover or visibility for a year; passing sections replaces all sections.",
		permission: "annual:write",
		supportsIdempotency: true,
	},
	{
		name: "upsert_annual_section",
		title: "新增 / 更新年度板块",
		titleEn: "Upsert annual section",
		description:
			"按 key 新增或更新单个板块，可设置类型、标题、Markdown 正文、结构化 items、可见性与排序，不影响其他板块。",
		descriptionEn:
			"Add or update a single section by key with kind, title, markdown body, structured items, visibility and order without touching other sections.",
		permission: "annual:write",
		supportsIdempotency: true,
	},
	{
		name: "publish_annual_report",
		title: "发布年度总结",
		titleEn: "Publish annual report",
		description: "把指定年份的年度总结发布到 /blog/annual。",
		descriptionEn: "Publish the annual report for a year to /blog/annual.",
		permission: "annual:publish",
		supportsIdempotency: true,
	},
	{
		name: "delete_annual_report",
		title: "删除年度总结",
		titleEn: "Delete annual report",
		description:
			"永久删除指定年份的年度总结及全部板块，必须显式传 confirm=true。",
		descriptionEn:
			"Permanently delete an annual report and all sections; requires explicit confirm=true.",
		permission: "annual:delete",
		destructive: true,
		supportsIdempotency: true,
	},
];

export function getAnnualMcpToolInfo(
	name: string,
): AnnualMcpToolInfo | undefined {
	return ANNUAL_MCP_TOOLS.find((tool) => tool.name === name);
}

/** 简历工作台 MCP 工具元数据 */
export const RESUME_MCP_TOOLS: AnnualMcpToolInfo[] = [
	{
		name: "get_resume_draft",
		title: "读取简历草稿",
		titleEn: "Get resume draft",
		description:
			"读取当前令牌所属用户的服务端简历草稿（与 /tools/resume 登录同步）；无草稿时返回空白工作区。",
		descriptionEn:
			"Read the server-side resume draft of the token owner (synced with /tools/resume); returns an empty workspace when none exists.",
		permission: "resume:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "save_resume_draft",
		title: "保存简历草稿",
		titleEn: "Save resume draft",
		description:
			"整体写入当前用户的服务端简历草稿（含 data / template / skillsMode / audience / sectionOrder），供网页端继续编辑。",
		descriptionEn:
			"Write the full resume workspace (data, template, skillsMode, audience, sectionOrder) to the server draft for continued web editing.",
		permission: "resume:write",
		supportsIdempotency: true,
	},
	{
		name: "update_resume_section",
		title: "更新单个简历板块",
		titleEn: "Update resume section",
		description:
			"按板块写入内容：文本板块传 text，经历列表板块传 entries（追加或替换），不影响其他板块。",
		descriptionEn:
			"Update one section: text for text sections, entries (append or replace) for entry-list sections, leaving other sections intact.",
		permission: "resume:write",
		supportsIdempotency: true,
	},
	{
		name: "get_resume_writing_guide",
		title: "获取写作 SOP 与案例",
		titleEn: "Get writing SOP and examples",
		description:
			"按校招（campus）/ 社招（experienced）获取定位、章节优先级、写作步骤、填写案例、自查清单与 Markdown / 指令速查。",
		descriptionEn:
			"Get campus vs. experienced positioning, section priority, writing steps, filled examples, checklists and Markdown command cheatsheet.",
		permission: "resume:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "check_resume_ats",
		title: "执行 ATS 检查",
		titleEn: "Check resume ATS",
		description:
			"对当前草稿（或显式传入的 workspace）执行 8 项低风险 ATS 检查并返回评分、明细与规范化单栏纯文本。",
		descriptionEn:
			"Run 8 low-risk ATS checks on the current draft (or an explicit workspace) and return score, details and normalized plain text.",
		permission: "resume:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "export_resume",
		title: "导出简历",
		titleEn: "Export resume",
		description:
			"导出 ats_text / markdown / json / html（自包含可打印 A4 HTML）。PDF 请使用网页端 window.print()，服务端不提供浏览器 PDF 渲染。",
		descriptionEn:
			"Export ats_text / markdown / json / html (self-contained printable A4 HTML). Use browser print for PDF; no server-side PDF renderer.",
		permission: "resume:export",
		readOnly: true,
		supportsIdempotency: false,
	},
];

export function getResumeMcpToolInfo(
	name: string,
): AnnualMcpToolInfo | undefined {
	return RESUME_MCP_TOOLS.find((tool) => tool.name === name);
}

/** 通知消息 / 公告 MCP 工具元数据 */
export const ANNOUNCEMENT_MCP_TOOLS: AnnualMcpToolInfo[] = [
	{
		name: "list_announcements",
		title: "通知消息列表",
		titleEn: "List announcements",
		description:
			"列出站点通知消息 / 公告（草稿、定时、发送中、已发送、失败、已取消），返回状态、通道、收件人范围与发送统计。",
		descriptionEn:
			"List site announcements (draft, scheduled, sending, sent, failed, cancelled) with status, channels, audience and delivery counts.",
		permission: "announcements:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "get_announcement",
		title: "通知消息详情",
		titleEn: "Get announcement",
		description:
			"按 id 获取公告详情，包含 Markdown 正文、收件人范围、来源（手动 / API / MCP / GitHub）与发送统计。",
		descriptionEn:
			"Get an announcement by id with Markdown body, audience, source (manual / API / MCP / GitHub) and delivery counts.",
		permission: "announcements:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "preview_announcement",
		title: "预览通知消息",
		titleEn: "Preview announcement",
		description:
			"传入标题、正文 Markdown 与收件人范围，返回邮件主题、渲染后的富文本 HTML、站内通知正文、跳转链接与预计收件人数。",
		descriptionEn:
			"Preview an announcement from title, Markdown body and audience: email subject, rendered HTML, in-app text, link and estimated recipient counts.",
		permission: "announcements:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "list_announcement_recipients",
		title: "通知消息收件人",
		titleEn: "List announcement recipients",
		description:
			"查看某条公告的收件人投递记录（登录名、邮箱、通道、状态与错误信息）。",
		descriptionEn:
			"List delivery records for an announcement (login, email, channels, status and errors).",
		permission: "announcements:read",
		readOnly: true,
		supportsIdempotency: false,
	},
	{
		name: "create_announcement_draft",
		title: "创建通知消息草稿",
		titleEn: "Create announcement draft",
		description:
			"创建通知消息草稿（类型 release / announcement / maintenance，通道 in_app / email，收件人 all / owners / logins / emails）。传 publish=true 且具备 announcements:send 时立即发送或按 scheduledAt 定时发送；重复 dedupeKey 返回已有记录。",
		descriptionEn:
			"Create an announcement draft (kind release / announcement / maintenance, channels in_app / email, audience all / owners / logins / emails). With publish=true and announcements:send it sends immediately or schedules at scheduledAt; a duplicate dedupeKey returns the existing record.",
		permission: "announcements:write",
		supportsIdempotency: true,
	},
	{
		name: "update_announcement",
		title: "更新通知消息",
		titleEn: "Update announcement",
		description:
			"按 id 更新草稿 / 定时 / 失败公告的标题、摘要、正文、链接、类型、通道、收件人或定时时间；未传字段保留原值。",
		descriptionEn:
			"Update title, summary, body, link, kind, channels, audience or schedule of a draft / scheduled / failed announcement; omitted fields keep their values.",
		permission: "announcements:write",
		supportsIdempotency: true,
	},
	{
		name: "send_announcement",
		title: "发送通知消息",
		titleEn: "Send announcement",
		description:
			"发送指定公告：无 scheduledAt 立即写入站内通知并投递邮件，传未来 scheduledAt 则定时发送；重复调用对已处理收件人幂等。",
		descriptionEn:
			"Send an announcement: immediately creates in-app notifications and queues emails, or schedules for a future scheduledAt; repeated calls are idempotent per recipient.",
		permission: "announcements:send",
		supportsIdempotency: true,
	},
	{
		name: "cancel_announcement",
		title: "取消定时通知",
		titleEn: "Cancel announcement",
		description: "取消尚未开始发送的定时公告（scheduled → cancelled）。",
		descriptionEn:
			"Cancel a scheduled announcement that has not started sending (scheduled → cancelled).",
		permission: "announcements:write",
		supportsIdempotency: true,
	},
];

export function getAnnouncementMcpToolInfo(
	name: string,
): AnnualMcpToolInfo | undefined {
	return ANNOUNCEMENT_MCP_TOOLS.find((tool) => tool.name === name);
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
	if (granted.has("posts:write")) granted.add("posts:read_own");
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
