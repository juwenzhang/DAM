# ADR-0002: 统一 SEO/GEO 输出与路由体验（骨架屏 / 错误边界 / 预加载）

- Status: Accepted
- Date: 2026-12-20

## 背景

阶段 4 需要补齐每个路由的 loading / error / 404 体验、Link 预加载以及全站 SEO / GEO。原状：

- 只有根路由有 `title` / `description`，子路由没有独立 head、没有 Open Graph / Twitter Card、没有 canonical / JSON-LD；
- 没有 `pendingComponent` / `errorComponent` / `notFoundComponent`，数据加载时无反馈，异常会整页崩；
- 404 仅渲染组件，HTTP 仍为 200；
- 博客数据用 `fs.readFile` 相对路径读取，Nitro 生产产物中找不到文件（`/blog` 500）；
- 预加载虽然开了 `defaultPreload: "intent"`，但 `defaultPreloadStaleTime: 0` 导致点击时重复请求。

## 决策

### 1. SEO / GEO

- 新增 `src/lib/seo.ts`，用 `pageHead()` 统一生成 title、description、robots、canonical、Open Graph、Twitter Card；用 `absoluteUrl()` 统一处理绝对 URL（读取 `VITE_SITE_URL`，缺省回退 `https://dam.luhanxin.com`）。
- JSON-LD 用类型化 builder（`jsonLdPerson` / `jsonLdWebsite` / `jsonLdBlogPosting` / `jsonLdBreadcrumb` / `jsonLdItemList` / `jsonLdSoftwareSourceCode` / `jsonLdCollectionPage` / `jsonLdProfilePage` / `jsonLdFaq`），经 head `scripts` 输出并转义 `<`。
- 每个公开路由都输出自己的 `head`；父布局路由不输出 canonical（`canonical: false`），canonical 只由最终子路由输出，避免 `<link>` 跨路由重复。
- `robots.txt`、`sitemap.xml`、`llms.txt` 采用动态服务端路由（`src/routes/*[.]*.ts`）而非 `public/` 静态文件，复用 `SITE_URL`、`posts-index.json` 与 `PROJECT_SEEDS`。
- `robots.txt` 放行搜索与 AI 搜索/浏览类爬虫，屏蔽 `/api/`。
- 关于页增加可见 FAQ 区块 + `FAQPage` JSON-LD，博客详情增加 TL;DR（来自 description）、作者与时间。
- 生成 1200×630 的默认分享图 `public/og.webp`。
- 根文档 `lang="zh-CN"`，补充 favicon、preload 头像、字体 preconnect。

### 2. 路由 Loading / Error / 404

- `src/router.tsx` 配置全局默认：`defaultPendingComponent`、`defaultErrorComponent`、`defaultNotFoundComponent`、`defaultPendingMs: 150`、`defaultPendingMinMs: 300`。
- 新增 `src/components/layout/RouteStates.tsx`：按页面结构定制的骨架屏、`RouteError`（支持重试）、404 面板；骨架屏使用 `.skeleton` 流光样式，适配暗/亮主题。
- 有 loader 的路由分别指定贴合布局的 `pendingComponent`。
- 不存在资源在 loader 中 `throw notFound()`，SSR 返回 404 状态码（`/blog/$slug`、项目详情、`/$` 兜底）；路由外包 `notFoundComponent`。

### 3. Link 预加载

- `router.tsx`：`defaultPreload: "intent"`、`defaultPreloadDelay: 80`、`defaultPreloadStaleTime: 30_000`、`defaultPreloadGcTime: 5 * 60_000`。
- 关键入口 `<Link>` 显式加 `preload="intent"`（Header、Footer、首页入口卡片、博客卡片、作品集卡片、项目详情 Tab）。
- 根文档增加头像 `preload` 与字体 `preconnect`（同时使用 `<link rel="preload">` 优化首屏资源）。

### 4. 博客内容打包方式

- 新增 `src/features/blog/content.ts`，使用 `import.meta.glob` + `?raw` 在构建期内联 `src/data/posts-index.json` 与 `src/data/posts/*.md`。
- `src/features/blog/server.ts`、`sitemap.xml`、`llms.txt` 统一复用 `readPostsIndex()` / `readPostMarkdown()`，不再使用 `fs.readFile` 相对路径。

## 理由

- `pageHead` 收敛 meta 规则，避免每个路由手写导致漏标签、属性名写错（`og:*` 用 `property`、`twitter:*` 用 `name`）或忘记绝对 URL。
- 动态站点文件与内容数据同源，新增文章 / 仓库后无需手改 robots / sitemap 内容。
- 骨架屏贴合页面布局比全局转圈体验更稳定；`pendingMs` / `pendingMinMs` 避免闪烁；`notFound()` 保证 404 语义，利于 SEO。
- `preloadStaleTime: 30s` 让 hover 预取在点击时真正复用，同时服务端已有 GitHub API 缓存，不会放大外部请求。
- 构建期内联解决 Nitro 产物无源文件的问题，同时保持 Markdown 解析仅在服务端进行。

## 后果

- 新增可索引路由时必须调用 `pageHead` 并确认 sitemap / llms 清单；新增异步路由必须配置 `loader`（在 `head` 之前）与合适的 `pendingComponent`。
- 内容更新（`posts-index.json` / `posts/*.md`）在本地 dev 下热更新，生产环境需要重新构建部署后才会进入 bundle、sitemap 与 llms.txt。
- 线上需要在 Vercel 配置 `VITE_SITE_URL=https://dam.luhanxin.com`，否则 canonical / og:image / sitemap 使用默认回退域名。
- 详细 SOP 见 `docs/guides/seo-geo.md`。

## 相关

- `docs/guides/seo-geo.md`
- `docs/architecture/overview.md`
- `docs/guides/content-workflow.md`
- 外部参考：`webrtc/docs/seo-guide.md`、`webrtc/docs/geo-guide.md`
