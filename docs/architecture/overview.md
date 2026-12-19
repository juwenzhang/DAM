# 架构概览

技术底座：TanStack Start + TanStack Router（file-router）+ TanStack Query + Tailwind CSS + Shadcn。
服务端：TanStack Start Server Functions（BFF）+ 服务端路由（MCP / robots / sitemap / llms）。
外部服务：ImageKit（图片 + Markdown 原始文件，规划接入）、GitHub API、数据库（PostgreSQL / MySQL / Redis 只读 MCP 工具）。

## 数据流

```text
浏览器
  ├─ 页面导航 → route loader / TanStack Query
  │                └─ Server Functions（createServerFn）→ GitHub API / 本地数据 / Markdown 解析
  ├─ MCP 调用 → /api/github（按请求头 Authorization 使用客户端自带 GitHub Token，不消耗站点 Token）、/api/database（服务端路由，只读工具）
  └─ 爬虫 / AI 抓取 → SSR HTML + /robots.txt / /sitemap.xml / /llms.txt
```

服务端负责密钥、缓存、错误降级、Markdown 解析与 sanitize。
所有第三方 API 经 Server Functions 代理；外部接口失败时返回缓存 / 空状态 / 静态兜底，不导致整页崩溃。

## 目录与模块

- `src/routes/`：file-based 路由
  - 页面：`/`、`/blog`、`/blog/$slug`、`/projects`（布局 + tabs，默认跳转 `/projects/github`）、`/projects/github`、`/projects/github/$owner/$repo/*`、`/projects/material-icons`、`/work`、`/internship`、`/experience`、`/about`、`/$`（404）；旧 `/projects/$owner/$repo/*` 307 重定向到新路径
  - 服务端路由：`api/(mcp)/github.ts`、`api/(mcp)/database.ts`、`robots[.]txt.ts`、`sitemap[.]xml.ts`、`llms[.]txt.ts`
- `src/features/blog/`：文章索引与 Markdown 解析、渲染
  - `content.ts`：Vite `import.meta.glob` 构建期内联 `posts-index.json` 与 `posts/*.md`
  - `server.ts`：`getPosts` / `getPostBySlug` Server Functions
  - `markdown.ts`：gray-matter + remark/rehype + sanitize + 代码高亮 / Mermaid
- `src/features/projects/`：作品集数据与展示
  - `ProjectsTabs.tsx`：作品集子路由 tab 配置（GitHub / Material Icons，后续在线工具在此扩展）
  - `material-icons-page.tsx`：Material Icons 图标浏览、搜索、筛选与在线 SVG 链接复制
  - `server.ts`：GitHub 仓库 / 提交 / 活动 / 语言占比 / README / 代码浏览 Server Functions（含内存缓存与降级）；站点页面使用服务端环境变量 Token，MCP 请求通过 `github-request-auth.ts` 的 AsyncLocalStorage 上下文改用客户端自带 Token 并绕过全局缓存
  - `github-request-auth.ts`：解析 `Authorization: Bearer` / `X-GitHub-Token` 并为单次 MCP 请求建立请求级 Octokit 上下文
  - `mcp-market-page.tsx` / `mcp-suite-page.tsx` / `github-mcp-panel.tsx` / `database-mcp-panel.tsx` / `mcp-tools.ts` / `database-mcp-tools.ts` / `mcp-shared.tsx`：作品集 MCP Market（`/projects/mcp`）与套件页（`/projects/mcp/github`、`/projects/mcp/database`）
- `src/features/github/`：GitHub 个人统计与贡献图（TanStack Query + Server Functions）
- `src/features/experience/`：工作 / 实习数据模型、时间线、筛选
- `src/data/`：`profile.ts`、`projects.ts`、`experience.ts`、`material-icons.ts`（构建期生成的图标清单）、`material-icon-map.ts`、`posts-index.json`、`posts/*.md`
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

## SEO / GEO

- 每个公开路由通过 `pageHead()` 输出唯一 title / description / canonical / OG / Twitter / JSON-LD。
- 结构化数据按页面类型使用 `WebSite`、`Person`、`ProfilePage`、`BlogPosting`、`ItemList`、`SoftwareSourceCode`、`CollectionPage`、`FAQPage`、`BreadcrumbList`。
- 站点级文件为动态服务端路由，数据与 `posts-index.json`、`PROJECT_SEEDS`、`SITE_URL` 同源。
- 默认分享图：`public/og.png`（1200×630）；文章可用 `coverImage` 覆盖。
- 站点公开地址：`VITE_SITE_URL`（生产域名 `https://dam.luhanxin.com`，未配置时代码回退该地址）。

详细约定与检查清单见 `docs/guides/seo-geo.md`；决策见 `docs/adr/ep-2-seo-geo-route-states.md`。

## 国际化（i18n）

- Paraglide：`baseLocale = zh-CN`（无前缀），`en` 使用 `/en/...` URL 前缀。
- `src/server.ts` 通过 `paraglideMiddleware` 注入请求级 locale；`src/router.tsx` 使用 `deLocalizeUrl` / `localizeUrl` 做路由 rewrite，路由表保持无前缀路径。
- 文案统一维护在 `messages/zh-CN.json` 与 `messages/en.json`，组件只通过 `m.*()` 读取；新增规范与迁移进度见 `docs/guides/i18n.md`。
- `pageHead()` 会按当前 locale 输出 canonical / `og:url` / `og:locale`。
