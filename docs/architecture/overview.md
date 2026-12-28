# 架构概览

技术底座：TanStack Start + TanStack Router（file-router）+ TanStack Query + Tailwind CSS + Shadcn。
服务端：TanStack Start Server Functions（BFF）+ 服务端路由（REST API v1 / MCP / robots / sitemap / llms）。
外部服务：ImageKit（图片 + Markdown 原始文件）、GitHub API、通过 Vercel Integrations 接入的基础设施（MongoDB Atlas、Supabase / Postgres、Upstash Redis，见 `docs/guides/vercel-integrations.md`）以及自建 GitHub OAuth 登录、数据库（PostgreSQL / MySQL / MariaDB / SQL Server / MongoDB / Redis / Elasticsearch / ClickHouse）、消息队列（Kafka / RabbitMQ / Pulsar / MQTT）、向量与图数据库（Qdrant / Milvus / Weaviate / ChromaDB / Neo4j）、注册 / 配置中心（etcd / ZooKeeper / Nacos / Consul）——后三类均为用户自带连接的远程只读 MCP 工具。

## 数据流

```text
浏览器
  ├─ 页面导航 → route loader / TanStack Query
  │                └─ Server Functions（createServerFn）→ GitHub API / 本地数据 / Markdown 解析
  ├─ REST API → /api/v1/{posts,posts.$slug,projects,site,me}（统一 Actor 与 application service；公开读取支持 Cookie / API Key，写操作需 API Key 对应 scope，未登录保留预览限制）
  ├─ MCP 调用 → /api/github（按请求头 Authorization 使用客户端自带 GitHub Token，不消耗站点 Token）、/api/database、/api/mq、/api/vector、/api/register-config（服务端路由，均支持标准 MCP Streamable HTTP；远程套件在每次工具调用的 arguments.connection 中动态传入连接信息，兼容 Playground JSON 信封）、/api/blog（站内令牌鉴权、工具级权限与写操作幂等）
  └─ 爬虫 / AI 抓取 → SSR HTML + /robots.txt / /sitemap.xml / /llms.txt
```

服务端负责密钥、缓存、错误降级、Markdown 解析与 sanitize。
所有第三方 API 经 Server Functions 代理；外部接口失败时返回缓存 / 空状态 / 静态兜底，不导致整页崩溃。

## 工作区包与分层

- `packages/contracts`（`@dam/contracts`）：纯类型与 zod schema 契约，按模块分目录（如 `@dam/contracts/auth/actor`）。只能依赖 `@dam/domain` 与 `zod`，禁止引用应用代码、React、Tiptap 或 Node 内置模块。
- `packages/domain`（`@dam/domain`）：纯领域规则、类型与路径约定（如 `@dam/domain/blog/post`、`@dam/domain/media/imagekit-paths`），不依赖任何外部运行时包。
- `packages/server-kit`（`@dam/server-kit`）：通用服务端运行时——`db/`（Prisma 连接池与 `postgres-url`、MongoDB 读模型连接 `mongo.server.ts`；Prisma 生成目录为 `packages/server-kit/src/generated/prisma`）、`cache/redis.server.ts`、`http/`（`api-response`、`api-rate-limit`、`openapi`）、`mcp/`、`mail/`、`outbox/`、`security/remote-network.ts`。
- `packages/media`（`@dam/media`）：ImageKit 媒体适配与封面生成（`imagekit.server.ts`、`cover.server.ts`），以及按 Actor 权限上传媒体的用例（`media.service.server.ts`）。
- `packages/notifications`（`@dam/notifications`）：通知邮件的 Outbox 消费（`outbox.server.ts`）与邮件模板变量构造（`email.server.ts`）。
- `packages/collab`（`@dam/collab`）：Hocuspocus 常驻服务入口与协作令牌 / 文档服务（`collab-token.server.ts`、`collab-document.service.server.ts`）。
- `packages/worker`（`@dam/worker`）：Outbox 轮询 worker 入口。`@dam/worker` 与 `@dam/collab` 只依赖 `@dam/*` 包与第三方运行时，tsdown 通过 `deps.alwaysBundle` 将 `@dam/*` 源码打入独立产物，不再 alias 根 `src`。
- `src/modules/<module>`：只保留 `application/`、`infrastructure/`、`web/`、`servers/`、`seed/` 等应用层代码；跨模块契约与领域类型统一从 `@dam/contracts/*`、`@dam/domain/*` 引用。
- 分层规则由 `pnpm check` 中的 `scripts/check-architecture.mjs` 强制校验：包内不得出现越界依赖或 `#/` / `@/` 应用路径，应用层不得绕过包入口引用 `packages/*/src`。后续迁移其他语言时，以 `@dam/contracts` 与 REST OpenAPI 作为协议边界。各包说明见 `packages/*/README.md`，完整依赖图与新增包流程见 `docs/architecture/workspace-packages.md`。

## 目录与模块

- `src/routes/`：file-based 路由
  - 页面：`/`、`/api-docs`（API 文档页面：Swagger UI + 获取 API Key 入口）、`/blog`、`/blog/$slug`、`/about`（关于 / 经历 / 作品集 Tabs，含 `/about/experience`、`/about/projects` 及作品集子页签 `/about/projects/github`、`/about/projects/github/$owner/$repo/*`、`/about/projects/material-icons`、`/about/projects/mcp` 与 `/about/projects/mcp/{blog,github,database,mq,vector,register-config}` 套件页）、`/account/mcp`（站内 MCP 令牌、API Key 与权限申请管理，含 `/account/mcp/tokens`、`/account/mcp/api-keys`、`/account/mcp/permissions`）、`/account/posts`（个人文章管理）、`/settings/manage`（站长站点管理：文章 / 分享链接 / 用户管理 Tabs，含待审核通过/驳回；个人资料、作品集与经历管理 Tabs 仅站点主所有者可见）、`/settings/about`（站长关于页内容编辑）、`/$`（404）；旧 `/projects/*`、`/work`、`/internship`、`/account/api-keys`、`/experience` 307 重定向到新路径，旧 `/blog/manage` 308 重定向到 `/settings/manage`（保留查询参数）
  - 服务端路由：`api/v1/{me,posts,posts.$slug,reviews,media,projects,projects.$id,site,notifications,notifications.$id,notifications.read-all,users,users.$id,openapi[.]json}.ts`（REST API v1，统一 `{ data }` / `{ error }` 与 `X-API-Version: v1`，支持 Cookie 与 API Key）、`api/internal/outbox.ts`（Outbox 补偿端点，`CRON_SECRET` 保护）、`api/(mcp)/github.ts`、`api/(mcp)/database.ts`、`api/(mcp)/mq.ts`、`api/(mcp)/vector.ts`、`api/(mcp)/register-config.ts`、`api/(mcp)/blog.ts`、`robots[.]txt.ts`、`sitemap[.]xml.ts`、`llms[.]txt.ts`
- `src/modules/auth/`：统一认证主体与 API Key
  - 契约（`@dam/contracts/auth/`）：`actor.ts`（`Actor` 类型与权限断言）、`viewer.ts`、`api-key.ts`（API Key DTO / scope 元数据）
  - `application/`：`auth.service.server.ts`（GitHub 身份与 Cookie 登录态）、`actor.service.server.ts`（Cookie 登录态 → Actor、`requireOwnerActor` / `requirePrimaryOwnerActor`）、`api-key.service.server.ts`（API Key 管理用例）、`api-key-actor.server.ts`（`/api/v1` Bearer API Key → Actor、scope 校验）、`cli-actor.server.ts`（本地维护脚本站长 Actor）
  - `infrastructure/`：`session.server.ts`、`github-oauth.server.ts`、`api-keys.server.ts`（哈希存储、创建 / 撤销 / 校验）
  - `web/`：`functions.ts`、`api-key.functions.ts`、`api-keys-panel.tsx`、`use-viewer.ts`、`auth-pages.tsx`
- `src/modules/users/`：站点用户与角色管理
  - 契约：`@dam/contracts/users/user.ts`；应用层：`infrastructure/users.server.ts`（登录落地、站长查询、按 login 查询）、`application/user.service.server.ts`（站长用户列表 / 角色修改）、`web/functions.ts`、`web/admin-users-panel.tsx`
- `src/modules/notifications/`：站内通知与邮件 Outbox
  - 契约：`@dam/contracts/notifications/notification.ts`；应用层：`application/notification.service.server.ts`、`web/functions.ts`；Outbox 消费与邮件构造位于 `@dam/notifications/outbox.server.ts` / `@dam/notifications/email.server.ts`
- `src/modules/blog/`：博客业务域
  - 契约（`@dam/contracts/blog/`）：`post.ts`（编辑器输入 / 发布 / 删除 DTO）、`review.ts`（审核 DTO）、`share.ts`（分享令牌 DTO）、`api.ts`（公开 API DTO）
  - 领域（`@dam/domain/blog/`）：`post.ts`（`PostMeta` / `Post` / `TocItem` 类型、`BLOG_CACHE_SCHEMA`、双语标题摘要与协作者回退）、`preview.ts`（未登录访客正文预览切分）
  - `editor-extensions.ts`：Tiptap 编辑器扩展配置（依赖 Tiptap / lowlight，保留在应用层）
  - `infrastructure/`：`post.repository.server.ts`（Redis → PostgreSQL + MongoDB → ImageKit 读取链路）、`search.repository.server.ts`（相关度搜索与筛选）、`search-terms.repository.server.ts`（搜索热词）、`markdown.server.ts`（gray-matter + remark/rehype + sanitize + 代码高亮 / Mermaid）
  - `application/`：`publish.service.server.ts`（发布 / 草稿 / 导入 / 删除 / 编辑器数据）、`review.service.server.ts`（提交审核 / 审核）、`share.service.server.ts`（限时分享链接）、`post-query.service.server.ts`（按 Actor 的读取 / 搜索 / 热词查询）、`markdown.service.server.ts`（Markdown 渲染）
  - `web/`：`functions/`（`read.functions.ts`、`admin.functions.ts`、`account.functions.ts`、`review.functions.ts`、`share.functions.ts` 等 Server Functions）、`components.tsx`（列表 / 卡片 / 详情 / 筛选）、`editor.tsx`、`my-posts.tsx`、`toc.tsx`
  - Blog MCP 位于 `src/modules/mcp/servers/blog/`（`server.ts` 工具执行与动态注册、`handler.server.ts` 请求处理、`writing-guide.ts` 写作提示词、`panel.tsx` 套件面板）；`src/modules/mcp/web/` 提供 `/account/mcp` 令牌与权限管理面板、站内 MCP Server Functions，以及文章卡片 / 详情页的 MCP 引导弹窗（`mcp-hint.tsx`）
- PostgreSQL 表补充：`api_keys`（API Key 哈希 / 前缀 / scopes / 过期 / 撤销）、`outbox_events`（事件类型 / payload / 重试状态）、`mcp_users`（用户权限档案）、`mcp_access_tokens`（限时令牌哈希 / scopes / 撤销 / 最近使用）、`mcp_idempotency_keys`（写操作幂等记录）、`users`（统一用户信息 / 头像）、`post_collaborators`（文章协作者）、`notifications`（站内通知 / 邮件状态）、`mcp_access_requests`（权限申请与审批）、`blog_search_terms`（搜索热词统计）、`site_profile`（个人资料与关于页内容 `about_content`，单行）、`projects`（作品集清单、项目时间线、双语详情 Markdown 与排序 / 显隐）、`experiences`（工作 / 校园 / GitHub 等经历双语内容与排序 / 显隐）
- `src/modules/projects/`：作品集业务域
  - 契约（`@dam/contracts/projects/`）：`project.ts`（后台视图 DTO）、`cover.ts`（封面上传 / 预览结果）
  - 领域（`@dam/domain/projects/`）：`project.ts`（`ProjectSeed` / `ProjectStar` / `ProjectStatus` 类型）；`seed/`：`projects.seed.ts`（默认项目清单）
  - `application/`：`project.service.server.ts`（Redis → PostgreSQL → seed fallback 的查询与 CRUD / 排序 / 缓存失效）、`project-cover.service.server.ts`（封面上传、AI 提示词与预览生成）
  - `web/`：`functions.ts`（站长作品集与封面 Server Functions）、`admin-projects-panel.tsx`、`components/`（`ProjectsTabs.tsx`、`project-components.tsx`、`activity-chart.tsx`、`language-chart.tsx`、`material-icons-page.tsx`）
- `src/modules/github/`：GitHub 数据层与请求级认证
  - `application/github-identity.server.ts`：从站点个人资料与公开作品集动态解析 GitHub login / 组织列表；`web/functions.ts`：作品集 GitHub Server Functions、缓存与降级；`web/profile.functions.ts`：首页 GitHub 资料 / 贡献 / 动态 Server Functions；`web/components.tsx`：首页统计条与贡献热力图；`infrastructure/request-auth.server.ts`：解析 `Authorization: Bearer` / `X-GitHub-Token` 的请求级 Octokit 上下文
- 媒体包（详见上节）：领域路径约定在 `@dam/domain/media/imagekit-paths.ts`，ImageKit 适配与封面生成在 `@dam/media`（`media.service.server.ts` 负责按 Actor 上传媒体并登记 `media_assets`，`imagekit.server.ts` 负责上传 / 读取 / 列举 / 删除，`cover.server.ts` 负责封面提示词、AI 生成与回退渲染）
- `src/modules/mcp/`：MCP 平台与套件
  - 契约（`@dam/contracts/mcp/`）：`permissions.ts` 权限矩阵与工具元数据、`types.ts` 管理视图与 `McpAuthContext` 类型、`remote.ts` 远程连接 / 工具响应类型
  - `application/`：`capabilities.server.ts`（当前登录用户 MCP 能力只读查询）、`actor.server.ts`（MCP 鉴权结果 → 统一 Actor）
  - `infrastructure/`：`tokens.server.ts` 令牌申请 / 校验 / 权限解析、`requests.server.ts` 权限申请与审批
  - `web/`：`functions.ts` 站内 Server Functions、`panel.tsx` 令牌管理面板、`access-request-panel.tsx` 权限审批面板、`mcp-hint.tsx` 文章页引导与提示词弹窗、`components/` MCP Market / 套件壳层 / 通用远程 Panel 与 Playground
  - `servers/`：`blog/`、`github/`、`database/`、`mq/`、`vector/`、`register-config/` 各自的 `handler.server.ts`（HTTP 入口）、`tools.ts`、`remote.ts`（服务端连接驱动 + SSRF 防护）与 `panel.tsx`
- `src/modules/experience/`：工作 / 校园 / 项目 / GitHub 经历
  - 领域：`@dam/domain/experience/experience.ts`（经历类型、分类与日期 / 本地化纯函数）
  - `application/experience.service.server.ts`：Redis → PostgreSQL → seed 读取、经历 CRUD / 排序 / 幂等 seed
  - `seed/experience.seed.ts`：静态 seed fallback、项目经历派生与 `buildExperienceEntries`
  - `web/functions.ts`、`web/admin-experience-panel.tsx`：主所有者经历管理 Server Functions 与后台面板
  - `web/components.tsx`：双栏时间线、分类筛选与经历卡片
- `src/modules/site/`：站点业务域
  - 契约（`@dam/contracts/site/site.ts`）：个人资料、关于页与站点启动数据 DTO
  - 领域（`@dam/domain/site/`）：`profile.ts`（`SiteProfileData` / `TechLogo`）、`about.ts`（关于页双语内容类型）
  - `seed/`：`profile.seed.ts`、`about.seed.ts`（默认 seed / DB 异常 fallback）
  - `application/`：`site-content.service.server.ts`（`SiteProfile`（含 `aboutContent`）的 Redis → PostgreSQL → seed fallback、更新 / 恢复默认、seed 初始化）
  - `web/`：`functions.ts`（站长个人资料 / 关于页 Server Functions）、`profile-context.tsx`、`root-data.ts`（根布局注入与 head 读取）、`admin-profile-panel.tsx`、`admin-about-panel.tsx`、`share-resume.tsx`（简历卡片分享 / 导出）
- `src/data/`：仅保留静态展示数据 `material-icons.ts`、`material-icon-map.ts`（文章、经历与静态图片资源已迁移到 ImageKit / PostgreSQL / MongoDB / 模块 seed）
- `src/components/layout/`：Header / Footer / PageHeader / StatStrip / RouteStates（骨架屏 + 错误 + 404）
- `src/lib/seo.ts`：统一 SEO / GEO 生成（meta、canonical、Open Graph、Twitter Card、JSON-LD）
- `src/router.tsx`：路由实例与全局 loading / error / 404 / 预加载默认配置
- `src/components/decor/`：本地装饰素材（见 `docs/guides/visual-assets.md`）
- `src/server.ts`：TanStack Start 自定义服务端入口，接入 Paraglide SSR middleware
- `messages/`：多语言文案源文件（`zh-CN.json` / `en.json`）
- `src/paraglide/`：Paraglide 生成的 i18n 产物（不要手改）

## 渲染与路由体验

- 全站 SSR：页面 HTML、head 元数据、JSON-LD 均在服务端输出，供搜索引擎与 AI 爬虫抓取。
- 数据加载：路由 `loader` 调 Server Functions；无依赖请求用 `Promise.all` 并行（参考 `webrtc/docs/async-performance-guide.md`）。
- Loading：`src/router.tsx` 配置 `defaultPendingComponent` 与 `defaultPendingMs: 150` / `defaultPendingMinMs: 300`；带 loader 的路由配置贴合页面布局的 `pendingComponent`（骨架屏定义在 `RouteStates.tsx`，样式 `.skeleton` 在 `styles.css`）。
- Error：全局 `defaultErrorComponent = RouteError`，展示重试（`reset()` + `router.invalidate()`）与返回首页。
- 404：loader 中 `throw notFound()` + `notFoundComponent`，SSR 返回 404 状态码；不存在 / 兜底页面 `noindex`。
- 预加载：`defaultPreload: "intent"`、`defaultPreloadDelay: 80`、`defaultPreloadStaleTime: 30_000`；关键 `<Link>` 显式 `preload="intent"`。
- 滚动恢复：`scrollRestoration: true` + `getScrollRestorationKey: (location) => location.href`。key 使用 rewrite 后的 canonical 路由（含 query / hash），使中英文切换（`history.replace` 会生成新 `__TSR_key`）保持当前滚动位置；机制与定位过程见 `docs/guides/tanstack-router-scroll-restoration-case-study.md`。

## SEO / GEO

- 每个公开路由通过 `pageHead()` 输出唯一 title / description / canonical / OG / Twitter / JSON-LD。
- 结构化数据按页面类型使用 `WebSite`、`Person`、`ProfilePage`、`BlogPosting`、`ItemList`、`SoftwareSourceCode`、`CollectionPage`、`FAQPage`、`BreadcrumbList`。
- 站点级文件与 JSON-LD 为动态数据：个人资料来自 `getSiteProfile()`、关于页内容来自 `getSiteAbout()`、作品集来自 `getPublicProjects()`、经历来自 `getPublicExperiences()`（PostgreSQL + Redis + seed fallback），博客来自远程仓库，站点地址来自 `SITE_URL`；根布局 / 首页 SEO title 与 description、`llms.txt` 简介均按个人资料动态生成，不写死姓名 / handle / 方向。
- 默认分享图：ImageKit `dam-site/og.webp`（1200×630）；文章可用 `coverImage` 覆盖。
- 站点公开地址：`VITE_SITE_URL`（生产域名 `https://dam.luhanxin.com`，未配置时代码回退该地址）。

详细约定与检查清单见 `docs/guides/seo-geo.md`；决策见 `docs/adr/ep-2-seo-geo-route-states.md`。

## 国际化（i18n）

- Paraglide：`baseLocale = zh-CN`（无前缀），`en` 使用 `/en/...` URL 前缀。
- `src/server.ts` 通过 `paraglideMiddleware` 注入请求级 locale；`src/router.tsx` 使用 `deLocalizeUrl` / `localizeUrl` 做路由 rewrite，路由表保持无前缀路径。
- 文案统一维护在 `messages/zh-CN.json` 与 `messages/en.json`，组件只通过 `m.*()` 读取；新增规范与迁移进度见 `docs/guides/i18n.md`。
- `pageHead()` 会按当前 locale 输出 canonical / `og:url` / `og:locale`。
