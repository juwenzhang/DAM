# 架构概览

技术底座：TanStack Start + TanStack Router（file-router）+ TanStack Query + Tailwind CSS + Shadcn。
服务端：TanStack Start Server Functions（BFF）+ 服务端路由（MCP / robots / sitemap / llms）。
外部服务：ImageKit（图片 + Markdown 原始文件，规划接入）、GitHub API、通过 Vercel Integrations 接入的基础设施（MongoDB Atlas、Supabase / Postgres、Upstash Redis，见 `docs/guides/vercel-integrations.md`）以及自建 GitHub OAuth 登录、数据库（PostgreSQL / MySQL / MariaDB / SQL Server / MongoDB / Redis / Elasticsearch / ClickHouse）、消息队列（Kafka / RabbitMQ / Pulsar / MQTT）、向量与图数据库（Qdrant / Milvus / Weaviate / ChromaDB / Neo4j）、注册 / 配置中心（etcd / ZooKeeper / Nacos / Consul）——后三类均为用户自带连接的远程只读 MCP 工具。

## 数据流

```text
浏览器
  ├─ 页面导航 → route loader / TanStack Query
  │                └─ Server Functions（createServerFn）→ GitHub API / 本地数据 / Markdown 解析
  ├─ MCP 调用 → /api/github（按请求头 Authorization 使用客户端自带 GitHub Token，不消耗站点 Token）、/api/database、/api/mq、/api/vector、/api/register-config（服务端路由，均支持标准 MCP Streamable HTTP；远程套件在每次工具调用的 arguments.connection 中动态传入连接信息，兼容 Playground JSON 信封）、/api/blog（站内令牌鉴权、工具级权限与写操作幂等）
  └─ 爬虫 / AI 抓取 → SSR HTML + /robots.txt / /sitemap.xml / /llms.txt
```

服务端负责密钥、缓存、错误降级、Markdown 解析与 sanitize。
所有第三方 API 经 Server Functions 代理；外部接口失败时返回缓存 / 空状态 / 静态兜底，不导致整页崩溃。

## 目录与模块

- `src/routes/`：file-based 路由
  - 页面：`/`、`/blog`、`/blog/$slug`、`/projects`（布局 + tabs，默认跳转 `/projects/github`）、`/projects/github`、`/projects/github/$owner/$repo/*`、`/projects/material-icons`、`/projects/mcp`（MCP Market）及 `/projects/mcp/{blog,github,database,mq,vector,register-config}` 套件页、`/account/mcp`（站内 MCP 令牌与权限申请管理）、`/account/posts`（个人文章管理）、`/settings/manage`（站长站点管理：文章 / 分享链接 / 个人资料 / 作品集 Tabs，含待审核通过/驳回）、`/settings/about`（站长关于页内容编辑）、`/experience`（工作与实习合并页）、`/about`、`/$`（404）；旧 `/projects/$owner/$repo/*`、`/work`、`/internship` 307 重定向到新路径，旧 `/blog/manage` 308 重定向到 `/settings/manage`（保留查询参数）
  - 服务端路由：`api/(mcp)/github.ts`、`api/(mcp)/database.ts`、`api/(mcp)/mq.ts`、`api/(mcp)/vector.ts`、`api/(mcp)/register-config.ts`、`api/(mcp)/blog.ts`、`robots[.]txt.ts`、`sitemap[.]xml.ts`、`llms[.]txt.ts`
- `src/features/blog/`：文章索引与 Markdown 解析、渲染
  - `repository.ts`：远程读取链路（Redis → PostgreSQL + MongoDB → ImageKit）；`publish.server.ts`：发布 / 草稿 / 导入服务；`content.ts` 与本地 fallback 已移除
  - `server.ts`：`getPosts` / `getPostBySlug` Server Functions
  - `markdown.ts`：gray-matter + remark/rehype + sanitize + 代码高亮 / Mermaid
  - `mcp/`：Blog MCP 工具与权限（`permissions.ts` 权限矩阵与工具元数据、`tokens.server.ts` 令牌申请 / 校验 / 权限解析、`idempotency.server.ts` 写操作幂等、`execute.server.ts` 工具执行与动态注册、`functions.ts` 站内 Server Functions、`panel.tsx` `/account/mcp` 令牌管理面板）
  - `mcp-hint.tsx`：文章卡片 / 详情页内嵌的 MCP 引导与提示词弹窗——引导配置 MCP（令牌入口 + CLI / `.mcp.json` 示例），按当前账号权限（`getMcpViewerCapabilitiesFn`）展示可复制的查 / 增 / 改 / 发布 / 删提示词
  - `toc.tsx`：桌面端与移动端文章目录，随页面滚动高亮当前章节，并在 TOC 内部自动滚动把高亮项滚入可视区域（移动端展开目录时同步定位）
- PostgreSQL 表补充：`mcp_users`（用户权限档案）、`mcp_access_tokens`（限时令牌哈希 / scopes / 撤销 / 最近使用）、`mcp_idempotency_keys`（写操作幂等记录）、`users`（统一用户信息 / 头像）、`post_collaborators`（文章协作者）、`notifications`（站内通知 / 邮件状态）、`mcp_access_requests`（权限申请与审批）、`blog_search_terms`（搜索热词统计）、`site_profile`（个人资料与关于页内容 `about_content`，单行）、`projects`（作品集清单与排序 / 显隐）
- `src/features/projects/`：作品集数据、展示与 MCP 套件
  - `components/`：作品集通用展示组件（`ProjectsTabs.tsx`、`project-components.tsx`、`activity-chart.tsx`、`language-chart.tsx`）与 `material-icons-page.tsx`
  - `components/mcp/`：`market-page.tsx`、`suite-page.tsx`、`shared.tsx`、`remote-mcp-panel.tsx`——MCP Market（`/projects/mcp`）、6 个套件页共用壳层与通用远程 Panel / Playground
  - `blog-mcp/`：`panel.tsx`——Blog MCP 套件面板（端点配置、令牌与权限引导、16 个工具清单、在线 Playground）
  - `github-mcp/`：`server.ts`（GitHub Server Functions、缓存与降级）、`request-auth.ts`（解析 `Authorization: Bearer` / `X-GitHub-Token` 的请求级 Octokit 上下文）、`tools.ts`、`panel.tsx`
  - `database-mcp/`：`remote.ts`（PostgreSQL / MySQL / MariaDB / SQL Server / MongoDB / Redis / Elasticsearch / ClickHouse 只读驱动 + SSRF 防护）、`tools.ts`、`panel.tsx`
  - `mq-mcp/`：Kafka / RabbitMQ / Pulsar / MQTT 远程只读（`remote.ts` / `tools.ts` / `panel.tsx`）
  - `vector-mcp/`：Qdrant / Milvus / Weaviate / ChromaDB / Neo4j 远程只读（`remote.ts` / `tools.ts` / `panel.tsx`）
  - `register-config-mcp/`：etcd / ZooKeeper / Nacos / Consul 远程只读（`remote.ts` / `tools.ts` / `panel.tsx`）
  - `shared/`：`remote-types.ts`、`remote-network.ts`（SSRF 校验、URL 解析、鉴权头）、`remote-result.ts`、`remote-mcp-route.ts`（远程 MCP 端点统一限流与响应）
- `src/features/github/`：GitHub 个人统计与贡献图（TanStack Query + Server Functions）
- `src/features/experience/`：经历数据模型（工作 / 校园 / 项目 / GitHub）、双栏时间线、分类筛选
- `src/features/site/`：站点内容服务与后台面板（`content.server.ts` 负责 `SiteProfile`（含关于页 `aboutContent`）/ `Project` 的 Redis → PostgreSQL → seed fallback、CRUD 与缓存失效；`functions.ts` 站长 Server Functions；`profile-context.tsx` / `root-data.ts` 根布局注入与 head 读取；`admin-profile-panel.tsx` / `admin-about-panel.tsx` / `admin-projects-panel.tsx`；`project-cover.server.ts` 负责作品集封面本地上传、AI 提示词与预览生成）
- `src/data/`：`profile.ts`、`projects.ts`（DB 化后保留为 seed / 类型 / fallback）、`experience.ts`、`material-icons.ts`、`material-icon-map.ts`（文章与静态图片资源已迁移到 ImageKit / PostgreSQL / MongoDB）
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
- 站点级文件与 JSON-LD 为动态数据：个人资料来自 `getSiteProfile()`、关于页内容来自 `getSiteAbout()`、作品集来自 `getPublicProjects()`（PostgreSQL + Redis + seed fallback），博客来自远程仓库，站点地址来自 `SITE_URL`。
- 默认分享图：ImageKit `dam-site/og.webp`（1200×630）；文章可用 `coverImage` 覆盖。
- 站点公开地址：`VITE_SITE_URL`（生产域名 `https://dam.luhanxin.com`，未配置时代码回退该地址）。

详细约定与检查清单见 `docs/guides/seo-geo.md`；决策见 `docs/adr/ep-2-seo-geo-route-states.md`。

## 国际化（i18n）

- Paraglide：`baseLocale = zh-CN`（无前缀），`en` 使用 `/en/...` URL 前缀。
- `src/server.ts` 通过 `paraglideMiddleware` 注入请求级 locale；`src/router.tsx` 使用 `deLocalizeUrl` / `localizeUrl` 做路由 rewrite，路由表保持无前缀路径。
- 文案统一维护在 `messages/zh-CN.json` 与 `messages/en.json`，组件只通过 `m.*()` 读取；新增规范与迁移进度见 `docs/guides/i18n.md`。
- `pageHead()` 会按当前 locale 输出 canonical / `og:url` / `og:locale`。
