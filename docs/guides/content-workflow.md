# 内容发布流程

## 图片上传
1. 上传到 ImageKit 对应目录
2. 设置 description、tags、customMetadata
3. 记录 filePath / URL
4. 前端通过 ImageKit URL + 变换参数展示

## 文章发布（当前仓库内数据流程）
1. 在 `src/data/posts/` 新建 Markdown，frontmatter 包含 `slug`、`title`、`description`、`date`、`tags`、`coverImage`。
   - `description` 会同时用于：列表卡片、详情页 `TL;DR` 区块、meta description、`og:description`、`BlogPosting.description`（GEO 建议 2–3 句直接答案，WHO/WHAT/WHY 清晰）。
   - `date` 使用 ISO 格式 `YYYY-MM-DD`，用于文章展示、`article:published_time`、`BlogPosting.datePublished`、sitemap `lastmod`。
   - `tags` 写入 `BlogPosting.keywords`；`coverImage` 非空时用于列表缩略图、详情页头图和该文章的 `og:image`（站内路径如 `/blog-covers/<slug>.webp`，未填回退 `public/og.webp`）。
2. 生成封面图：在 `scripts/generate-blog-covers.mjs` 的 `COVERS` 中登记提示词，运行 `pnpm generate-covers -- --only <slug>`，由 imglink.ai 生成并压缩为 `public/blog-covers/<slug>.webp`（1200×630，WebP）。匿名 key 会限流，可配置 `IMGLINK_API_KEY`；不要直接把 imglink.ai 生成 URL 写进索引，运行时必须引用本地文件。
3. 在 `src/data/posts-index.json` 追加对应条目（`slug`、`title`、`titleEn`、`description`、`descriptionEn`、`date`、`tags`、`coverImage`、`filePath`）。
4. 本地 `pnpm dev` 可直接预览；内容通过 `src/features/blog/content.ts` 的 `import.meta.glob` 构建期内联，**生产环境需要重新 `pnpm build` 并部署**。
5. 列表页读索引、详情页按 slug 读取对应 Markdown；服务端解析 frontmatter 与正文，输出 sanitize 后的 HTML，并从 `h2` / `h3` 自动提取 TOC（生成稳定 `id` 与 `toc` 数据，无需手写目录）。
6. 新文章会自动进入 `/sitemap.xml`、`/llms.txt`，并由 `/blog/$slug` 输出独立 head（title / description / canonical / OG / `BlogPosting` JSON-LD）。
7. 发布前验证：
   ```bash
   pnpm exec tsc --noEmit
   pnpm exec biome check
   pnpm build
   pnpm preview --port 4173
   curl -s http://localhost:4173/blog/<slug> | grep -E '<title>|canonical|og:|ld\+json'
   ```
   浏览器检查：列表封面、详情头图、桌面端右侧粘性目录、移动端折叠目录、点击跳转与滚动高亮、中英文目录标签、系统减少动态效果模式。

## 文章发布（接入 ImageKit 后）
1. 本地编写 Markdown，包含 frontmatter：slug、title、description、date、tags、coverImage
2. 上传 .md 到 ImageKit 的 posts 目录
3. 更新 posts-index.json，加入对应条目（记录 version / 缓存版本参数）
4. 如遇 CDN 缓存，更新版本参数或执行失效策略
5. 确认列表页读索引、详情页读 Markdown（详情页按版本参数拉取最新内容）
6. 保持 `src/features/blog/server.ts` 对页面暴露的 Server Functions 不变，仅替换数据来源实现

## 页面级内容更新
- 个人信息 / 联系方式 / 技术栈：修改 `src/data/profile.ts`（同步影响关于页、首页、Person JSON-LD、FAQ、llms.txt）。
- 作品集清单：修改 `src/data/projects.ts`（新仓库自动进入 `/projects/github`、`/sitemap.xml`、`/llms.txt`）；GitHub 动态元数据由 Server Functions 拉取。
- 工作 / 实习经历：修改 `src/data/experience.ts`（影响 `/experience` 合并页；旧 `/work`、`/internship` 重定向到 `/experience`）。
- 关于页 FAQ：修改 `src/routes/about.tsx` 中的 `ABOUT_FAQ`，可见答案与 `FAQPage` JSON-LD 自动保持一致。

## 草稿
草稿不直接上传到公开路径；发布时再上传。未在 `posts-index.json` 登记的 Markdown 不会出现在列表 / 详情 / sitemap / llms.txt 中。

## SEO / GEO 内容规范
- 标题：每篇唯一，关键词靠前；避免堆砌关键词。
- 摘要：结论先行，便于搜索引擎摘要与 AI 摘取。
- 正文：小标题用问题句、短段落 + 列表 / 表格；引用一手来源与数据；关键信息保留文字版本。
- 图片：所有内容图片写 `alt`；图表配文字说明。
- 发布后：可在 `/about` 与 `/blog/<slug>` 检查作者 / 时间 / TL;DR / FAQ 等 E-E-A-T 信号。

## 安全
Markdown 渲染后必须 sanitize。
