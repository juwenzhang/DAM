# 内容发布流程

## 图片上传

1. 上传到 ImageKit 对应 `dam-*` 目录（如正文图片 `dam-blog-content/<slug>/`，站点素材 `dam-site/`）
2. 设置 description、tags、customMetadata
3. 记录相对路径（如 `dam-blog-content/<slug>/<name>.webp`）
4. 前端通过 `imagekitUrl()` 统一生成 CDN URL + 变换参数展示

## 文章发布（远程存储流程）

> 本地 `src/data/posts/`、`src/data/posts-index.json` 与 `public/blog-covers/` 已删除。PostgreSQL 是元数据事实源，ImageKit 存储 Markdown 原始文件与封面图，MongoDB 保存解析后的读模型，Redis 提供版本化缓存。

### 方式一：站长工作台（推荐）

1. 使用站长账号（GitHub `juwenzhang` 或 Gmail `juwenzhangjzh@gmail.com`）登录；
2. 进入 `/blog/new` 写文章，或进入文章详情页点击「编辑文章」（`/blog/edit/$slug`）；
3. 支持直接导入本地 `.md` 文件，自动解析 frontmatter 并填入表单；
4. 点击「保存草稿」不会上传公开目录，草稿原文保存在 MongoDB；点击「发布文章」时：
   - 未指定封面会自动根据标题 / 摘要 / 标签调用 imglink.ai 生成并压缩为 WebP；结果按模型 / 尺寸 / version / prompt 哈希缓存在 Redis（TTL 默认 7 天，`COVER_CACHE_TTL_SECONDS` 可调），相同提示词重复预览直接命中缓存；失败时使用本地渐变封面兜底，429 会触发 60s 冷却避免反复请求；
   - Markdown 以不可变版本路径上传到 `dam-posts/<slug>/<version>.md`；
   - 封面上传到 `dam-blog-covers/<slug>/<version>.webp`；
   - Prisma 写入 PostgreSQL（文章、翻译、标签、版本），同步 MongoDB 读模型；
   - 递增 Redis `blog:version` 并预热新版本详情缓存。

### 方式二：命令行发布

```bash
pnpm blog:publish path/to/article.md
pnpm blog:publish path/to/article.md --draft
```

frontmatter 至少包含 `slug`、`title`、`description`、`date`、`tags`，可选 `titleEn`、`descriptionEn`、`coverPrompt`、`coverImage`。脚本走与工作台相同的 `publishPost` 服务端逻辑。

### 方式三：MCP 客户端

1. 登录站点后打开 `/account/mcp` 申请限时令牌（`dam_mcp_...`，有效期 1-366 天，可按权限范围 scopes 收窄；明文只展示一次）。
2. MCP 客户端接入 `POST /api/blog`，请求头携带 `Authorization: Bearer dam_mcp_...`（兼容 `X-MCP-Token`）：
   ```json
   {
     "mcpServers": {
       "dam-blog": {
         "type": "http",
         "url": "https://dam.luhanxin.com/api/blog",
         "headers": { "Authorization": "Bearer dam_mcp_xxx" }
       }
     }
   }
   ```
3. 工具与权限：
   - 普通访客（默认 `posts:read`）：`list_posts`、`get_post`，仅能读取已发布文章元数据 / 正文（HTML、TOC）。
   - 站长（`juwenzhang`，全部权限）：`list_posts`、`get_post`（含草稿与后台元数据）、`create_post`、`update_post`、`publish_post`、`delete_post`（需 `confirm=true`）、`publish_markdown`、`generate_post_cover`、`upload_media`。
4. 写工具支持 `idempotencyKey`（8-128 字符）：同一令牌 + 工具 + 幂等键在 24 小时内重放首次结果；相同键但参数不同会报冲突；失败会清理 pending 记录允许重试。
5. 权限数据保存在 PostgreSQL：`mcp_users`（站长自动 OWNER；普通访客 STANDARD，可在 `/account/mcp` 由站长追加授权）、`mcp_access_tokens`、`mcp_idempotency_keys`。首次部署新增表后执行一次 `pnpm db:push`。
6. 文章卡片与文章详情页顶部均提供「MCP 提示词」入口：弹窗内可复制 MCP 配置引导（令牌入口、Claude Code CLI / `.mcp.json` 示例）以及当前文章的提示词。提示词按当前登录用户的 MCP 权限展示：所有账号都有查 / 获取提示词；拥有 `posts:write` 追加新建 / 更新提示词；拥有 `posts:publish` 追加发布提示词；拥有 `posts:delete` 追加删除提示词；站长（全部权限）会看到完整增删改查更新提示词。
7. 文章详情页桌面端 TOC 除高亮当前章节外，目录内部滚动条会自动跟随文章滚动，把高亮项滚入可视区域；移动端展开目录时也会定位到当前章节。

### 多用户协作、审核与可见性

- **协作者**：`post_collaborators` 关联 `users`，文章卡片与详情页顶部展示作者/协作者头像与名字；旧文章回填站长为作者。
- **可见性**：文章支持 `public` / `private`。公开文章所有用户可见（未登录仍只展示预览）；私有文章仅站长与发布者可见，不进入公开列表、搜索、sitemap、llms、分享链接，也不上传到公开 ImageKit 路径。
- **审核流**：非站长作者通过工作台 / MCP `submit_for_review` 提交后进入 `pending_review`，待审核内容不生成公开资源；站长在 `/settings/manage?status=pending_review` 通过或驳回，系统写入通知并按配置发送邮件。
- **个人文章管理**：登录用户可在 `/account/posts` 管理自己的文章（筛选、编辑、提交审核、公开/私有切换、删除草稿 / 私有文章）；公开需要站长审核。
- **权限申请**：访客在 `/account/mcp` 提交权限申请与理由，站长审批后权限立即生效并通知申请人。
- **搜索筛选**：`/blog` 顶部支持全文内容、标签、协作者组合筛选，结果按相关度排序（标题 > 标签 > 摘要 > slug > 正文词频），搜索交互仅在客户端局部更新不整页刷新；发布 / 更新时维护 `searchText`，旧数据可运行 `pnpm db:backfill` 回填。搜索热词保存在 `blog_search_terms` 并使用 Redis 60s 缓存，前端展示热门搜索词可点击检索；MCP 提供 `search_posts` / `get_hot_searches` / `get_writing_prompt` / `create_post_share_link` 工具。
- **通知**：Header 铃铛展示站内通知与未读数量（60s 轮询，Redis 可选未读缓存）；提交审核、审核结果、权限申请与审批会触发通知；配置 `RESEND_API_KEY` 与 `RESEND_NOTIFICATION_TEMPLATE_ID` 后通过 Resend SDK 发送托管模板邮件，未配置自动降级为仅站内通知。

### 访问控制与缓存

- 未登录访客在博客详情页只拿到摘要与受限标记，正文 HTML / TOC / 内部文件路径不会下发；
- 登录用户可查看全文；
- 仅站长可写文章、导入 Markdown、编辑与发布；
- 缓存键包含 `blog:version` 与 `BLOG_CACHE_SCHEMA`；修改缓存结构时递增 `src/modules/blog/domain/post.ts` 的 `BLOG_CACHE_SCHEMA` 可自动隔离旧缓存。

### 发布前验证

```bash
pnpm exec tsc --noEmit
pnpm exec biome check
pnpm build
curl -s http://localhost:3000/blog/<slug> | grep -E '<title>|canonical|og:|ld\+json|ik.imagekit.io'
```

浏览器检查：列表封面、详情头图、TOC、中英文文案、未登录门禁与站长写作入口。

## 页面级内容更新

- 个人信息 / 联系方式 / 技术栈：仅站点主所有者（`luhanxin` 本人）登录后进入 `/settings/manage?tab=profile` 在线编辑（PostgreSQL `site_profile` 为事实源；同步影响 Header、Footer、首页、关于页、经历页、简历分享文本、Person JSON-LD、FAQ、`llms.txt` 与 SEO 元数据）。「恢复默认」会把当前 `src/modules/site/seed/profile.seed.ts` 的 seed 写回数据库。
- 关于页内容：仅站点主所有者可在 `/settings/about`（或 `/settings/manage` 顶部「编辑关于页」）在线编辑双语副标题 / 角色、简介段落、联系说明、仓库展示值、研发兴趣、技术能力分组（标题与条目、图标）、精选项目顺序与自定义 FAQ；PostgreSQL `site_profile.about_content` 为事实源，同步影响 `/about` 文案、FAQ、FAQPage JSON-LD 与简历分享。未填写自定义 FAQ 时沿用根据个人资料自动生成的默认 FAQ；「恢复默认」会写回 `src/modules/site/seed/about.seed.ts` 的 seed。
- 作品集清单：仅站点主所有者可在 `/settings/manage?tab=projects`（公开作品集页对主所有者显示「管理作品集」入口）在线增删改、设置项目起止时间、编辑双语项目详情 Markdown（显示在概览页）、上下排序、切换精选 / 可见状态（PostgreSQL `projects` 为事实源；项目经历按起止时间自动生成，同步影响 `/about/projects/github`、`/about/experience`、`/about` 精选项目、`sitemap.xml`、`llms.txt` 与 GitHub MCP 仓库列表）。封面支持直接上传本地图片（WebP / PNG / JPEG，自动裁切 1200×630 WebP 上传至 ImageKit `/dam-projects/covers/<owner>-<repo>` 并登记 `media_assets`），也支持编辑作品集专用的 AI 提示词、生成封面预览后确认上传；仍可手动填写封面 URL；替换或清空封面时会清理旧的托管文件与 `media_assets` 记录。封面展示于 `/about/projects/github` 列表与详情、`/about` 精选项目和 `/about/experience` 项目经历卡片（公司经历使用 `backgroundImage`），无图时保持原卡片样式。GitHub 动态元数据由 Server Functions 拉取；个人 login 来自站点个人资料中的 GitHub 地址，组织列表来自公开作品集 owner，不再硬编码账号。
- 数据初始化：首次部署或新环境执行 `pnpm db:push && pnpm db:seed-site`，会幂等地把 `src/modules/site/seed/profile.seed.ts`、`src/modules/site/seed/about.seed.ts`、`src/modules/projects/seed/projects.seed.ts` 与 `src/modules/experience/seed/experience.seed.ts` 写入数据库（不覆盖已有编辑数据，仅回填项目缺失的起止时间）。这些 seed 与 `domain/` 类型仅作为初始化 / DB 异常时的 fallback。
- 缓存：`site:profile:v1`、`site:about:v1`、`site:projects:v1`、`site:projects:admin:v1`、`site:experience:v1`、`site:experience:admin:v1`（TTL 300s），站长每次保存 CRUD 后自动失效并刷新根布局数据。
- 工作 / 实习经历：仅站点主所有者可在 `/settings/manage?tab=experience`（经历页对主所有者显示「管理经历」入口）在线增删改、排序、显隐；支持工作 / 实习、校园、GitHub 分类，中英文公司 / 角色 / 部门 / 地点 / 简介 / 亮点与链接、技术栈、相关项目 ID、Logo / 背景图 URL。PostgreSQL `experiences` 为事实源，同步影响 `/about`、`/about/experience` 与简历分享统计；项目类经历由数据库中的 Project 按起止时间自动生成；旧 `/work`、`/internship`、`/experience` 重定向到 `/about/experience`。
- 关于页 FAQ：修改 `src/routes/about/index.tsx` 中的 `getAboutFaq`，可见答案与 `FAQPage` JSON-LD 自动保持一致。

## 草稿

草稿不直接上传到 ImageKit 公开目录，原文保存在 MongoDB；只有 `PUBLISHED` 状态会出现在列表 / 详情 / sitemap / llms.txt 中。

## SEO / GEO 内容规范

- 标题：每篇唯一，关键词靠前；避免堆砌关键词。
- 摘要：用 2-3 句话说明文章要解决的问题、核心思路或结论，便于搜索引擎摘要与 AI 摘取。
- 正文：小标题用问题句、短段落 + 列表 / 表格；引用一手来源与数据；关键信息保留文字版本。
- 图片：所有内容图片写 `alt`；图表配文字说明。
- 发布后：可在 `/about` 与 `/blog/<slug>` 检查作者 / 时间 / TL;DR / FAQ 等 E-E-A-T 信号。

## 安全

Markdown 渲染后必须 sanitize。
