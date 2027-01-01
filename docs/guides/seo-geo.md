# SEO / GEO 与路由体验开发 SOP

> 参考方法论：`webrtc/docs/seo-guide.md`（传统 SEO）、`webrtc/docs/geo-guide.md`（生成式引擎优化）。
> 决策记录：`docs/adr/ep-2-seo-geo-route-states.md`。

本文档记录当前站点在 **SEO（搜索引擎 + 社交分享卡片）**、**GEO（AI 答案引擎可检索/可引用）**、**路由 loading / error / 404**、**Link 预加载** 四个方面的实现约定与操作流程。新增页面或修改内容时按此 SOP 执行。

---

## 1. SEO 基础约定

### 1.1 站点地址

- 全站唯一来源：环境变量 `VITE_SITE_URL`（公开配置，不是密钥），生产域名 `https://dam.luhanxin.com`，测试分支 `test` 使用 `https://test.dam.luhanxin.com`；未配置时代码回退到生产地址。
- `src/lib/seo.ts` 负责拼接绝对 URL：`canonical`、`og:url`、`og:image`、JSON-LD 里的 `url` 一律是绝对地址。
- 线上（Vercel）务必按环境配置：Production 分支填 `VITE_SITE_URL=https://dam.luhanxin.com`，`test` 分支 / Preview 填 `VITE_SITE_URL=https://test.dam.luhanxin.com`，修改后重新部署；配置步骤见 `docs/guides/development.md`「测试环境域名（test.dam.luhanxin.com）」。

### 1.2 每个可索引页面必须具备

- 唯一 `title`（≤ 60 字符，关键词靠前）
- 唯一 `description`（150–160 字符，含行动号召）
- 绝对地址 `canonical`（每页只能有一个）
- Open Graph：`og:type` / `og:title` / `og:description` / `og:url` / `og:image`（1200×630）/ `og:image:width|height|alt` / `og:site_name` / `og:locale`
- Twitter Card：`twitter:card=summary_large_image` / `twitter:title` / `twitter:description` / `twitter:image`
- 合适的 JSON-LD（见 §1.4）
- 一个 `<h1>`，语义化 HTML，内容图片有 `alt`

### 1.3 使用 `pageHead`

不要在路由里手写 meta 数组。统一调用 `src/lib/seo.ts`：

```ts
import { pageHead, jsonLdBreadcrumb, jsonLdBlogPosting } from "#/lib/seo";

export const Route = createFileRoute("/example")({
  loader: async () => loadSomething(), // 注意：loader 要写在 head 之前（类型推导要求）
  head: ({ loaderData }) =>
    pageHead({
      title: "示例页面 | DAM",
      description: "页面描述，150–160 字符。",
      path: "/example",
      type: "website",
      jsonLd: [
        jsonLdBreadcrumb([
          { name: "首页", path: "/" },
          { name: "示例页面", path: "/example" },
        ]),
      ],
    }),
  pendingComponent: ExampleSkeleton,
  errorComponent: RouteError,
  component: ExamplePage,
});
```

约定：

- `path` 传站内路径，工具内部转成绝对 canonical。
- `noIndex: true` 用于 404 / 不存在页面；此时传 `canonical: false`，避免输出指向不存在页面的 canonical。
- 父级布局路由如果也有 `head`，传 `canonical: false`，canonical 只由具体子路由输出（TanStack HeadContent 只按 name/property 去重 meta，`<link>` 不会跨路由去重）。

### 1.4 JSON-LD 映射

| 页面                                           | JSON-LD                                                 |
| ---------------------------------------------- | ------------------------------------------------------- |
| `/` 首页                                       | `WebSite` + `Person`                                    |
| `/blog`                                        | `BreadcrumbList` + `ItemList`                           |
| `/blog/$slug`                                  | `BlogPosting` + `BreadcrumbList`                        |
| `/about/projects/github`                       | `BreadcrumbList` + `ItemList`                           |
| `/about/projects/material-icons`               | `BreadcrumbList` + `CollectionPage`                     |
| `/about/projects/github/$owner/$repo` 及其子页 | `SoftwareSourceCode`（父布局）+ 各页 `BreadcrumbList`   |
| `/about/experience`（关于页经历 Tab）          | `CollectionPage` + `BreadcrumbList`                     |
| `/about`                                       | `ProfilePage` + `Person` + `FAQPage` + `BreadcrumbList` |
| `/tools`                                       | 无（工具集入口，开放索引）                              |
| `/tools/resume`                                | 无（`noIndex` + `robots.txt` 屏蔽，需登录）             |
| `/tools/rag`                                   | 无（`noIndex` + `robots.txt` 屏蔽，需登录）             |
| 404 / 不存在页                                 | 无（`noindex`）                                         |

JSON-LD 通过 head `scripts` 输出，`<` 已转义为 `\u003c` 防止提前闭合。

### 1.5 站点级文件（动态路由）

不使用 `public/` 静态文件，改为服务端路由，保证 URL 与内容数据同源：

| 路由           | 文件                          | 内容                                                         |
| -------------- | ----------------------------- | ------------------------------------------------------------ |
| `/robots.txt`  | `src/routes/robots[.]txt.ts`  | 放行常规爬虫与 AI 爬虫，`Disallow: /api/`，指向 sitemap      |
| `/sitemap.xml` | `src/routes/sitemap[.]xml.ts` | 静态页 + 博客文章（读 posts-index）+ 作品集种子仓库          |
| `/llms.txt`    | `src/routes/llms[.]txt.ts`    | 站点说明书：简介、核心页面、文章、作品集、作者信息、抓取说明 |

三个路由都带 `Cache-Control: public, max-age=3600, s-maxage=86400`。

---

## 2. GEO（生成式引擎优化）SOP

目标：让 ChatGPT Search / Perplexity / Google AI Overviews / Claude / Copilot 等能抓取、理解并引用站点内容。

### 2.1 技术层

- [x] 全站 SSR：标题、正文、meta、JSON-LD 均由服务端输出，不依赖 JS 执行。
- [x] `robots.txt` 放行 AI 爬虫：`OAI-SearchBot`、`ChatGPT-User`、`GPTBot`、`ClaudeBot`、`Claude-User`、`anthropic-ai`、`PerplexityBot`、`Perplexity-User`、`Google-Extended`、`Bingbot`、`Applebot-Extended`、`CCBot`。
- [x] `/llms.txt` 提供站点入口与作者实体信息。
- [x] `/sitemap.xml` 覆盖所有公开页面。
- [x] 站点实体一致：`Person`（name: luhanxin / alternateName: juwenzhang）全站同 `@id`，`sameAs` 指向 GitHub / X / 掘金。

### 2.2 内容层（发布文章 / 页面时遵循）

- 讲清问题与思路：文章 `description` 会渲染为详情页顶部 `TL;DR` 区块，同时作为 meta description、`og:description`、`BlogPosting.description`，用 2–3 句话说明文章要解决的问题、核心思路或结论。
- 小标题使用用户会问的句式；短段落 + 列表 + 表格。
- 显示作者与发布时间：博客详情页已展示作者（链接到 `/about`）与 `<time>`。
- `/about` 维护可见 FAQ 区块，并与 `FAQPage` JSON-LD 保持文字一致。
- 重要事实（学校、方向、技术栈、联系方式）只从 `src/modules/site/seed/profile.seed.ts` 读取，避免多处不一致；多语言展示字段同时提供 `focusEn` / `schoolEn` 等对应版本。
- `pageHead()` 会按当前 locale 本地化 canonical / `og:url` / `og:locale`，国际化规范见 `docs/guides/i18n.md`。
- 图片、图表关键信息保留文字说明 / `alt`。
- [x] `/tools` 与 `/about/projects/mcp/resume`、`/about/projects/mcp/announcements` 已加入 `sitemap.xml` 与 `llms.txt`；需登录的 `/tools/rag`、`/tools/resume` 保持 `noIndex` 并在 `robots.txt` 屏蔽
- [x] 首次访问按地区 / 浏览器语言自动 307 重定向到中英文版本；搜索引擎与 AI 爬虫保持原 URL，避免打乱语言分流与已索引页面

### 2.3 站外与衡量（运营动作，非代码）

- 在 GitHub README、掘金、知乎等保持同一作者名与简介一致。
- 观察来源域名 `chatgpt.com`、`perplexity.ai`、`gemini.google.com`、`copilot.microsoft.com` 的引荐流量。
- 定期在 AI 搜索里检索核心问题，检查引用情况。

---

## 3. 路由 Loading / Error / 404 SOP

### 3.1 全局默认（`src/router.tsx`）

- `defaultPendingComponent = PageSkeleton`
- `defaultErrorComponent = RouteError`
- `defaultNotFoundComponent = RouteNotFound`
- `defaultPendingMs = 150`：loader 在 150ms 内完成不显示骨架屏，避免闪烁。
- `defaultPendingMinMs = 300`：一旦显示骨架屏，至少停留 300ms，避免闪一下。

### 3.2 骨架屏组件（`src/components/layout/RouteStates.tsx`）

| 组件                                                 | 使用位置                                               |
| ---------------------------------------------------- | ------------------------------------------------------ |
| `PageSkeleton`                                       | 未单独配置的带 loader 路由（全局默认）                 |
| `HomeSkeleton`                                       | `/`                                                    |
| `BlogListSkeleton`                                   | `/blog`                                                |
| `BlogDetailSkeleton`                                 | `/blog/$slug`                                          |
| `ProjectsSkeleton`                                   | `/about/projects/github`                               |
| `RepoLayoutSkeleton`                                 | `/about/projects/github/$owner/$repo` 父布局           |
| `RepoOverviewSkeleton`                               | `/about/projects/github/$owner/$repo/` 概览子路由      |
| `ReadmeSkeleton`                                     | `readme` / `readme-zh`                                 |
| `CodeSkeleton`                                       | `code`                                                 |
| `RouteError`                                         | 全局错误兜底（`reset()` + `router.invalidate()` 重试） |
| `RouteNotFound` / `BlogNotFound` / `ProjectNotFound` | 404                                                    |

- 骨架屏使用 `.skeleton` 类（`src/styles.css` 的流光动画，暗/亮主题自适应），容器带 `aria-busy="true"`、`aria-live="polite"` 与 `sr-only` 文本。
- 数据加载仍通过 route `loader` + Server Functions；SSR 首屏直接输出真实内容，骨架屏在客户端导航且数据未就绪时显示。

### 3.3 404 与错误

- 不存在资源在 loader 中 `throw notFound()`，并配置 `notFoundComponent`，SSR 返回真正的 **404 状态码**（当前用于 `/blog/$slug`、项目详情、`/$` 兜底路由）。
- 页面 500 / loader 异常由 `RouteError` 捕获，显示「重试 / 返回首页」，不出现白屏。
- 骨架屏组件不要用数组下标做 key（Biome `noArrayIndexKey`），使用固定槽位 key。

---

## 4. Link 预加载 SOP

- `src/router.tsx` 默认配置：
  - `defaultPreload: "intent"`：hover / 触屏按下即预加载目标路由 loader。
  - `defaultPreloadDelay: 80`：短暂防抖，避免鼠标划过触发过多请求。
  - `defaultPreloadStaleTime: 30_000`：预加载数据 30s 内点击直接复用，不重复请求。
  - `defaultPreloadGcTime: 5 * 60_000`：预加载缓存回收时间。
- 关键入口 `<Link>` 显式写 `preload="intent"`：Header 导航、Footer 链接、首页入口卡片、博客卡片、作品集卡片、项目详情 Tab、返回链接。
- 仅对站内路由使用 `<Link>`；外链仍用 `<a target="_blank" rel="noopener noreferrer">`。
- 新增列表/卡片时，链接统一加 `preload="intent"`（默认值已生效，显式声明便于代码检索与约束）。

---

## 5. 新增页面 Checklist

1. 在 `src/routes` 新建文件；带数据加载的页面用 loader 调 Server Functions（外部 API 必须经服务端代理）。
2. 若是异步路由：`loader` 写在 `head` **之前**（否则 TanStack Router 的类型推导会丢失 `useLoaderData` 类型）。
3. 用 `pageHead` 写唯一 title / description / path / JSON-LD；需要 canonical 的页面由本路由输出，父布局传 `canonical: false`。
4. 配置 `pendingComponent`（复用或新增骨架屏）、必要时 `notFoundComponent`；错误兜底由全局 `RouteError` 负责。
5. 卡片/导航 Link 加 `preload="intent"`。
6. 若页面需要进入 sitemap / llms.txt，更新 `src/routes/sitemap[.]xml.ts` 与 `src/routes/llms[.]txt.ts` 的静态页清单。
7. 内容图片写 `alt`；首屏 LCP 图片可加 `fetchPriority="high"`。
8. 若页面属于公开站内工具，补 `jsonLdWebApplication()` 并同步 `llms.txt` / `sitemap.xml`；需登录的工具保持 `noIndex` 且在 `robots.txt` 屏蔽。
9. 本地验证见 §6。

---

## 6. 验证 SOP

### 6.1 本地命令

```bash
pnpm exec tsc --noEmit          # 类型检查
pnpm exec biome check <files>   # 代码规范 / 格式
pnpm build                      # 生产构建（同时重新生成 routeTree.gen.ts）
```

### 6.2 预览环境检查 SSR 输出

```bash
pnpm preview --port 4173
# 另开终端：
curl -s http://localhost:4173/ | grep -E '<title>|canonical|og:|ld\+json'
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:4173/blog/nope      # 期望 404
curl -s -o /dev/null -w "%{http_code}\n" http://localhost:4173/not-exist       # 期望 404
curl -s http://localhost:4173/robots.txt
curl -s http://localhost:4173/sitemap.xml
curl -s http://localhost:4173/llms.txt
```

检查点：

- 每个页面只有一个 `<title>`、一个 `rel="canonical"`，`og:title` / `og:url` 与当前页一致。
- 博客详情存在 `BlogPosting` JSON-LD 与 `article:published_time`。
- 嵌套路由（项目详情子页）只有一个 canonical，父布局的 `SoftwareSourceCode` 仍在。
- 不存在的文章 / 项目 / 路径返回 404 且带 `noindex`。

### 6.3 上线后外部工具

| 工具                                                | 用途                                        |
| --------------------------------------------------- | ------------------------------------------- |
| Google Search Console                               | 提交 `/sitemap.xml`，查看索引状态与查询表现 |
| Bing Webmaster Tools                                | Bing 索引与 sitemap                         |
| Facebook Sharing Debugger / LinkedIn Post Inspector | 检查 `og:*` 分享卡片                        |
| Schema Markup Validator / Rich Results Test         | 校验 JSON-LD                                |
| PageSpeed Insights / Lighthouse                     | Core Web Vitals 与 SEO 评分                 |

---

## 7. 常见坑

1. **`head` 写在 `loader` 之前**：部分路由（带 `validateSearch` / `loaderDeps` / 显式返回类型的 loader）会出现 `loaderData` 类型变成 `undefined`，把 `loader` 放在 `head` 前面即可。
2. **`<link>` 不会跨路由去重**：父布局输出 canonical 会导致页面出现两个 canonical；canonical 只留给最终子路由。
3. **`og:image` 用相对路径**：社交爬虫抓不到，必须用 `absoluteUrl()` 拼绝对地址。
4. **默认 `og.webp` 人人相同**：文章有 `coverImage` 时 `pageHead({ image: post.coverImage })` 会覆盖默认分享图（仍会转成绝对 URL）。
5. **生产环境 `fs.readFile` 相对路径**：Nitro 产物中不存在 `src/data`；博客数据通过 `import.meta.glob(..., { query: "?raw", import: "default", eager: true })` 构建期内联（`src/features/blog/content.ts`），sitemap / llms 复用同一数据源。
6. **404 返回 200**：只是渲染 404 组件不够，需要在 loader 里 `throw notFound()` 才会返回 404 状态码。
7. **AI 爬虫被拦**：`robots.txt` 不要对 `OAI-SearchBot` / `PerplexityBot` / `Bingbot` 设 `Disallow`；`/api/` 保持屏蔽即可。
