# 项目协作总纲（AI Agent 入口）

## 1. 项目定位

个人博客 / 作品集 / 工作与实习经历数字枢纽。
技术底座：TanStack Start（React + Vite + file-router），Headless DAM 驱动的 Personal Dev Hub。

核心模块：

- 博客（Markdown）
- 作品集（Projects）
- 工作与实习经历（Work & Internship，含时间线筛选）
- 统计看板（Stats）
- 关于页（About）

## 2. 技术栈与硬性约束

- 包管理器：强制 pnpm，禁止 package-lock.json / yarn.lock
- 框架：TanStack Start + TanStack Router（file-router）
- 数据层：TanStack Query + Server Functions
- UI：Tailwind CSS + Shadcn
- 代码质量：Biome
- 编译器：React Compiler
- i18n：Paraglide（已启用 `zh-CN` 默认 + `en`；文案统一放 `messages/*.json`，组件用 `m.*()` 读取，规范见 `docs/guides/i18n.md`）
- 部署：Vercel（生产 `main` → `https://dam.luhanxin.com`，测试 `test` → `https://test.dam.luhanxin.com`）
- Markdown：gray-matter + remark/rehype，代码高亮用 Shiki / rehype-pretty-code
- 安全：Markdown 输出必须 sanitize，防 XSS
- SEO / GEO：公开页面统一通过 `src/lib/seo.ts` 的 `pageHead()` 输出唯一 title / description / canonical / Open Graph / Twitter Card / JSON-LD；异步路由必须配置骨架屏 loading、错误边界与 404（loader 中 `throw notFound()` 返回 404 状态码）；内部 `<Link>` 使用 `preload="intent"` 预加载。SOP 见 `docs/guides/seo-geo.md`
- API 层决策：默认使用 Server Functions；不引入 tRPC；不默认引入 oRPC。未来若需对外公开类型安全 API，优先评估 oRPC。

## 3. 核心架构规则

- 所有第三方 API 必须经过服务端 Server Functions 代理：ImageKit 私有操作、GitHub、统计服务等
- 密钥只能放服务端环境变量，前端只调用自己的 Server Functions
- `VITE_SITE_URL` 是公开的站点地址（用于 canonical / og:image / sitemap），不属于密钥；其余密钥禁止 `VITE_` 前缀
- 外部接口失败时返回缓存或空状态，不能整页崩溃
- 统一缓存、限流、错误降级
- 类型安全，避免 any
- Monorepo 分层：契约放 `@dam/contracts`、纯领域规则放 `@dam/domain`、通用服务端运行时放 `@dam/server-kit`、媒体能力放 `@dam/media`、通知 Outbox 邮件放 `@dam/notifications`；`@dam/worker` 与 `@dam/collab` 只依赖 `@dam/*` 包。应用层不得绕过包入口引用 `packages/*/src` 或旧的 `#/modules/*/contracts/*`、`#/modules/*/domain/*` 路径；分层规则由 `pnpm check`（`scripts/check-architecture.mjs`）强制校验，说明见 `docs/architecture/workspace-packages.md`。
- 生产环境不要用 `fs.readFile` 读 `src/data` 相对路径（Nitro 产物无源文件），静态内容用 Vite `import.meta.glob` 构建期内联

## 4. ImageKit 职责边界

图片与媒体：

- 作为媒体库 / DAM
- 支持 description、tags、customMetadata（title、author、category、projectId、company）
- 公司 Logo、项目截图、证书、头像统一走 ImageKit CDN + 变换参数

Markdown 文章：

- .md 作为原始文件存 ImageKit 的 posts 目录
- 不作为完整 CMS，只作原始文件存储 + CDN
- 元数据事实源为 PostgreSQL（Prisma `Post` / `PostTranslation` / `Tag` 等），发布时同步 MongoDB 读模型
- 列表页读 PG（经 Redis 版本化缓存），详情页按 slug 拉 ImageKit 上的 `.md` 并解析 frontmatter 与 Markdown
- 发布入口：站长工作台 `/blog/new`、`/blog/edit/$slug`（仅站长）或 `pnpm blog:publish <file.md>`
- 必须处理缓存刷新 / 版本参数（`blog:version` + `BLOG_CACHE_SCHEMA`），避免更新后读到旧内容；仓库内不再保留 `src/data/posts`、`posts-index.json` 或 `public/` 本地副本
- 草稿不得放公开路径
- 博客能力同时以远程 MCP 暴露于 `/api/blog`：站内 `/account/mcp` 申请限时令牌，PostgreSQL `mcp_users` / `mcp_access_tokens` / `mcp_idempotency_keys` 控制权限与写操作幂等（站长全权限，普通访客仅只读已发布文章），详见 `docs/guides/development.md`
- 多用户与协作：`users` 统一用户信息与头像，`post_collaborators` 记录作者/协作者（卡片与详情页展示）；文章支持 `public` / `private` 可见性与 `pending_review` 审核状态：公开文章所有用户可见（未登录保留预览限制），私有文章仅站长与发布者可见且不上公开 ImageKit/缓存/搜索/分享；非站长作者发布需提交审核（`/settings/manage?status=pending_review`）；个人文章管理页 `/account/posts`；站内通知 + Header 铃铛 + 可选 Resend 邮件；访客权限申请在 `/account/mcp` 审批

## 4.1 站点内容（个人资料 / 关于页 / 作品集）数据规则

- PostgreSQL `site_profile`（单行 id=1，其中 `about_content` JSON 保存关于页双语内容）、`projects` 与 `experiences` 是站点文案的事实源；类型与默认文案分别位于 `@dam/domain/site/`（profile.ts / about.ts）、`@dam/domain/projects/project.ts`、`@dam/domain/experience/experience.ts` 与 `src/modules/site/seed/`、`src/modules/projects/seed/`、`src/modules/experience/seed/`，仅作为 seed / 类型 / DB 异常 fallback
- 读取链路：Redis 缓存 `site:profile:v1`、`site:about:v1`、`site:projects:v1`、`site:projects:admin:v1`、`site:experience:v1`、`site:experience:admin:v1`（TTL 300s）→ PostgreSQL → seed fallback；写操作仅站点主所有者（`requirePrimaryOwnerActor()`），保存后失效缓存并刷新根布局
- 后台入口：`/settings/manage?tab=profile`（个人信息，支持恢复默认 seed）、`/settings/about`（关于页双语简介、研发兴趣、技术能力分组、精选项目、自定义 FAQ，支持恢复默认 seed）、`/settings/manage?tab=projects`（作品集 CRUD、项目时间线、排序、精选 / 显隐、双语项目详情 Markdown（概览页渲染）；封面支持独立上传与作品集专用提示词 AI 生成，统一裁切为 1200×630 WebP 存入 ImageKit 并登记 `media_assets`；替换封面时清理旧托管文件；封面展示于 `/about/projects/github` 列表 / 详情、`/about` 精选项目与 `/about/experience` 项目经历卡片，缺省沿用原样式）与 `/settings/manage?tab=experience`（工作 / 实习、校园、GitHub 经历动态 CRUD、排序、显隐、双语字段、亮点、技术栈、链接与图片 URL）
- 公开关于页 / 作品集 / 经历页对主所有者显示管理入口；首次部署执行 `pnpm db:push && pnpm db:seed-site` 幂等回填；全站（Header / Footer / 首页 / About / Experience / 简历分享 / GitHub 作品集 / llms.txt / sitemap / SEO JSON-LD）统一从 DB 数据渲染

## 5. 工作与实习经历数据规则

- PostgreSQL `experiences` 为事实源；`src/modules/experience/seed/experience.seed.ts` 仅作为 seed / DB 异常 fallback
- 字段：id、seedKey、category、type、company / companyEn、companyLogo、backgroundImage、coverImage、role / roleEn、department / departmentEn、location / locationEn、startDate、endDate、summary / summaryEn、highlights / highlightsEn、techStack、relatedProjects、links、visible、sortOrder
- category 支持 work / campus / project / github（经历页：work 在左栏，campus / project / github 在右栏）；后台可维护 work / campus / github，project 类经历由 `projects` 表按起止时间自动派生
- type 支持 full-time / internship / part-time / contract（用于工作经历类型徽标）
- endDate 为 null 表示“至今”；日期格式为 `YYYY-MM`
- 后台入口 `/settings/manage?tab=experience`（仅站点主所有者）；经历页与关于页对主所有者展示管理入口
- 统一使用 `/about/experience` 展示工作与实习经历，支持分类筛选；旧 /work、/internship、/experience 保留 307 重定向到 /about/experience
- 公司 Logo / 背景图走 ImageKit（后台填写 URL）

## 6. 文档导航（按需读取，不要默认全读）

- 产品范围：docs/product/prd.md
- 分阶段路线图：docs/product/roadmap.md
- 架构概览：docs/architecture/overview.md
- Workspace 包与分层：docs/architecture/workspace-packages.md（各包说明见 packages/*/README.md）
- 博客存储迁移设计：docs/architecture/blog-storage-migration.md
- 架构决策记录：docs/adr/
  - ep: docs/adr/ep-1-use-file-router.md
  - ep: docs/adr/ep-2-seo-geo-route-states.md
- 开发指南：docs/guides/development.md
- 测试体系（Rstest 单元 / 集成 / Playwright E2E / 视觉回归 / CI）：docs/guides/testing.md
- 内容发布流程：docs/guides/content-workflow.md
- Vercel Integrations 接入教程（环境变量申请）：docs/guides/vercel-integrations.md
- 文件上传选型与 ImageKit 学习指南：docs/guides/imagekit-upload.md
- ImageKit 目录设计与操作指导：docs/guides/imagekit-operations.md
- SEO / GEO 与路由体验 SOP：docs/guides/seo-geo.md
- 国际化指南：docs/guides/i18n.md
- 国际化踩坑复盘（STAR）：docs/guides/i18n-locale-switch-case-study.md
- TanStack Router 滚动恢复复盘（STAR + SOP）：docs/guides/tanstack-router-scroll-restoration-case-study.md
- 自定义域名实操记录：docs/guides/custom-domain.md
- 本地 Docker Compose 与 Caddy HTTPS 开发：docs/guides/local-docker.md
- Railway 常驻服务（Collab / Worker）：docs/guides/railway-services.md
- 视觉素材与 OG 图：docs/guides/visual-assets.md
- 环境变量模板：.env.example

规则：只在当前任务涉及对应领域时读取相关文档；不要每次加载全部 docs。

## 7. 执行规范

- 开始前先读取当前仓库状态，不要覆盖已有文件
- 新增依赖用 pnpm add，新增依赖前说明原因
- 按 docs/product/roadmap.md 分阶段推进，一次只做一个明确模块
- 先给简短计划，再修改代码
- 密钥只放服务端，不提交真实密钥
- 缺失 API Key 时用 mock/fallback，不要阻塞开发
- 完成后报告：改了什么、如何用 pnpm 验证、下一步建议
- 分支流程：从最新 `main` 切功能分支开发，完成后先合入 `test` 分支并在 `https://test.dam.luhanxin.com` 验证，通过后再合入 `main` 发布生产；不要把未经 `test` 验证的改动直接合入 `main`
