# 开发指南

## 环境

- Node.js（建议与 `@types/node` 版本保持一致）
- pnpm ≥ 9（lockfileVersion 9.0）

## 启动

```bash
pnpm install
pnpm dev
```

## 分支与发布流程（test → main）

- `main`：生产分支，部署到 `https://dam.luhanxin.com`；生产上线通知由 `main` 的 CI 通过后自动触发。
- `test`：测试集成分支，部署到 `https://test.dam.luhanxin.com`（Vercel 绑定该分支）。
- 开发流程：从最新 `main` 切功能分支开发 → 完成后先合入 `test` 分支，在 `https://test.dam.luhanxin.com` 验证 → 验证通过后再把 `test` 合入 `main` 发布生产。不要把未经 `test` 分支验证的改动直接合入 `main`。
- `test` 域名与分支级环境变量配置见下文「测试环境域名（test.dam.luhanxin.com）」。
- 注意：当前 `.github/workflows/ci.yml` 只在 push `main` 和 PR 到 `main` 时触发，push `test` 分支不会自动跑 CI；合入 `main` 前请在本地跑 `pnpm check` / `pnpm test`（或后续把 `test` 加入 CI 触发分支）。

## 常用命令

- `pnpm add <pkg>`：新增依赖
- `pnpm build`：构建（同时重新生成 `src/routeTree.gen.ts` 与 `src/paraglide`）
- `pnpm preview --port 4173`：预览生产构建（验证 SSR / 404 / SEO 输出）
- `pnpm exec tsc --noEmit`：TypeScript 类型检查（CI 中需先执行 `pnpm build` 生成 Paraglide 产物）
- `pnpm check`：Biome 检查 + 架构分层检查（`pnpm check:arch` 可单独执行）
- `pnpm test`：Rstest 单元 + 集成测试（无需数据库 / Redis）
- `pnpm test:e2e`：Playwright E2E 与视觉回归测试（需先 `pnpm build`）；完整说明见 `docs/guides/testing.md`
- `pnpm blog:publish <file.md> [--draft]`：通过服务端发布流程把 Markdown 发布 / 保存草稿到 ImageKit + PostgreSQL + MongoDB + Redis
- `pnpm rag:reindex`：重建平台知识库索引（只收录已发布公开内容，供 `/tools/rag` 检索；详见 `docs/guides/rag.md`）

> PWA（Web App Manifest + Service Worker 离线缓存 + 安装引导）只在生产构建注册；验证方式与缓存策略见 `docs/guides/pwa.md`。

## 环境变量

复制 `.env.example` 为 `.env.local`，按 `.env.example` 中的变量填写：

| 变量                         | 用途                                                                                                                                              | 必需                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- |
| `IMAGEKIT_PUBLIC_KEY`        | ImageKit 公共 key                                                                                                                                 | 接 ImageKit 时                                  |
| `IMAGEKIT_PRIVATE_KEY`       | ImageKit 私有 key（仅服务端）                                                                                                                     | 接 ImageKit 时                                  |
| `IMAGEKIT_URL_ENDPOINT`      | ImageKit 端点 URL（服务端上传 / 拉取使用）                                                                                                        | 接 ImageKit 时                                  |
| `VITE_IMAGEKIT_URL_ENDPOINT` | 与上一项同值的公开 URL endpoint 别名（浏览器端拼 CDN 图片地址使用，不是密钥）                                                                     | 接 ImageKit 时（Vercel 也需配置）               |
| `GITHUB_TOKEN`               | 站点页面（Server Functions：作品集 / commit / 活动图 / 统计）使用的 GitHub 访问令牌；MCP 端点不使用它                                             | 推荐（未配置会走未认证限额）                    |
| `GITHUB_ORG_TOKEN`           | 可选：访问组织仓库（`lhx-space`）的专用 token；不填时组织仓库走免认证公开 API（限额较低）                                                         | 组织有 token 策略限制时，建议配置               |
| `VITE_SITE_URL`              | 站点公开地址（SEO 的 canonical / og:image / sitemap / robots 使用；生产 `https://dam.luhanxin.com`，`test` 分支 `https://test.dam.luhanxin.com`） | 线上推荐（未填回退 `https://dam.luhanxin.com`） |
| `MONGODB_URI`                | MongoDB Atlas 连接串（Vercel Integration 自动注入）                                                                                               | 接 MongoDB 时                                   |
| `POSTGRES_*`                 | Supabase / Vercel Postgres 连接变量（`POSTGRES_URL`、`POSTGRES_POOLER_HOST`、`POSTGRES_PRISMA_URL` 等，Integration 自动注入）                     | 接 Supabase 数据库时                            |
| `SUPABASE_*`                 | Supabase 项目 URL、JWT secret、anon / service_role / publishable / secret key（Integration 自动注入；服务端密钥禁止 `VITE_`）                     | 接 Supabase 时                                  |
| `VITE_PUBLIC_SUPABASE_*`     | Supabase 公开变量（URL、anon key、publishable key，可下发浏览器）                                                                                 | 接 Supabase 前端时                              |
| `REDIS_URL`                  | Upstash Redis TLS 连接串 `rediss://...`（Integration 自动注入，仅服务端）                                                                         | 接 Redis 时                                     |
| `GITHUB_OAUTH_CLIENT_ID`     | GitHub OAuth App Client ID（仅用于站点 GitHub 登录，与 `GITHUB_TOKEN` 无关）                                                                      | 需要登录时                                      |
| `GITHUB_OAUTH_CLIENT_SECRET` | GitHub OAuth App Client Secret（仅服务端）                                                                                                        | 需要登录时                                      |
| `AUTH_SESSION_SECRET`        | 登录会话 Cookie 的 HMAC 签名密钥；建议 `openssl rand -base64 32` 生成，未配置时回退 `GITHUB_OAUTH_CLIENT_SECRET`                                  | 推荐                                            |
| `GITHUB_OAUTH_REDIRECT_URI`  | 可选：显式指定 OAuth 回调地址（默认按请求来源拼 `/api/auth/github`）                                                                              | 反向代理 / 自定义域名时可选                     |

规则：密钥只放服务端环境变量，不要加 `VITE_` 前缀；`.env.local` 已被 `.gitignore` 忽略，禁止提交。
例外：`VITE_SITE_URL` 是公开的站点地址，不是密钥，可以加 `VITE_` 前缀以便浏览器端生成绝对 URL；`VITE_PUBLIC_SUPABASE_*` 仅放可公开的 URL / anon / publishable key。

> MongoDB、Supabase、Upstash Redis 通过 **Vercel Integrations / Marketplace** 一键开通并自动注入环境变量，完整申请步骤、`vercel env pull` 本地同步与排查见 `docs/guides/vercel-integrations.md`。
> 文件上传 CDN 选型（ImageKit vs Cloudinary）、ImageKit 开通步骤、上传方式与安全清单见 `docs/guides/imagekit-upload.md`；ImageKit 存储目录约定与日常操作见 `docs/guides/imagekit-operations.md`；博客迁移到云存储的整体设计见 `docs/architecture/blog-storage-migration.md`。

### GitHub Token 获取与配置

1. 登录 GitHub → 右上角头像 → **Settings** → **Developer settings** → **Personal access tokens**。
2. 二选一创建：
   - **Fine-grained token（推荐）**
     1. 进入 **Fine-grained tokens** → **Generate new token**；
     2. Token name 任意（如 `dam-local`），Expiration 自定；
     3. Repository access：只需公开仓库时选 **Public repositories (read-only)**；要统计私有仓库则选 **Only select repositories** 并勾选对应仓库；
     4. Permissions 保持只读即可（需要读取仓库信息、commits、语言统计、contributors）；
     5. Generate token，复制 `github_pat_...`。
   - **Classic token**
     1. 进入 **Tokens (classic)** → **Generate new token (classic)**；
     2. 公开仓库只读勾选 `public_repo`；需要私有仓库勾选 `repo`；
     3. Generate token，复制 `ghp_...`。
3. 本地配置：在项目根目录的 `.env.local` 中写入：
   ```bash
   GITHUB_TOKEN=github_pat_xxx
   ```
4. **重启** `pnpm dev`（环境变量修改后需要重启生效）。
5. 验证：访问 `/about/projects` 会跳转到 `/about/projects/github`，应看到全仓库语言占比柱状图与动态统计；进入任意项目详情页应看到全历史活动折线图与提交记录。
6. 线上配置（Vercel）：Project → **Settings** → **Environment Variables** → 新增 `GITHUB_TOKEN`（Production / Preview 按需勾选）→ 保存后重新部署。

说明：

- 未配置时走未认证请求，限额 **60 次/小时**，容易 403（页面会降级显示空数据）；配置后限额 **5000 次/小时**。
- **MCP 端点（`/api/github`）与站点页面分开认证**：站点页面使用服务端环境变量里的 `GITHUB_TOKEN` / `GITHUB_ORG_TOKEN`；MCP 端点只使用每次请求头 `Authorization: Bearer <用户的 GitHub Token>`（兼容 `X-GitHub-Token`）里的用户自带 Token，不会消耗站点所有者的 Token，也不会读取站点缓存。未携带 Token 时回退到 GitHub 免认证公开接口（限额较低、仅公开仓库）。客户端配置方式见 `/about/projects/mcp/github`：
  ```json
  {
    "mcpServers": {
      "dam-github": {
        "type": "http",
        "url": "https://dam.luhanxin.com/api/github",
        "headers": { "Authorization": "Bearer ${GITHUB_TOKEN}" }
      }
    }
  }
  ```
  或在 Claude Code CLI 中：`claude mcp add --transport http dam-github https://dam.luhanxin.com/api/github --header "Authorization: Bearer $GITHUB_TOKEN"`。
- **Database MCP 支持的数据库**：PostgreSQL、MySQL、MariaDB、SQL Server、MongoDB、Redis、Elasticsearch、ClickHouse。连接信息由请求传入，每次调用建立独立连接；仅允许公网远程主机（拒绝本地 / 内网 IP 与域名），工具全部只读（SQL 仅允许 SELECT / WITH / SHOW / EXPLAIN 等只读语句，数据库写入被禁用）。新增驱动依赖：`mongodb`（MongoDB）、`mssql`（SQL Server）；Elasticsearch 与 ClickHouse 使用 HTTP 接口，无需额外 SDK。
- **MQ / Vector / Register & Config MCP**：`/api/mq` 支持 Kafka / RabbitMQ / Pulsar / MQTT（新增依赖 `kafkajs`、`mqtt`，RabbitMQ / Pulsar 走管理 HTTP API）；`/api/vector` 支持 Qdrant / Milvus / Weaviate / ChromaDB / Neo4j（HTTP 接口，Neo4j 仅允许只读 Cypher）；`/api/register-config` 支持 etcd / ZooKeeper / Nacos / Consul（etcd / Nacos / Consul 走 HTTP API，ZooKeeper 仅使用只读 4lw 命令 `ruok` / `srvr` / `mntr` / `conf`）。三套与 Database MCP 一样由请求传入连接信息、每次调用独立连接、仅允许公网远程主机且全部只读。
- **远程套件标准 MCP 适配**：`/api/database`、`/api/mq`、`/api/vector`、`/api/register-config` 同时兼容页面 Playground 的 JSON 信封与标准 MCP Streamable HTTP（无状态 JSON 模式）。客户端配置只包含端点，不写死连接地址或密码；连接信息在每次工具调用的 `arguments.connection` 中动态传入（对象或连接 URL 字符串均可）。MCP 工具名带引擎前缀（如 `postgres_list_tables`、`kafka_list_topics`、`qdrant_search_points`、`etcd_list_keys`），一个端点可访问任意目标连接。客户端配置示例（各套件页面会自动按表单生成）：
  ```json
  {
    "mcpServers": {
      "dam-database": {
        "type": "http",
        "url": "https://dam.luhanxin.com/api/database"
      }
    }
  }
  ```
  或在 Claude Code CLI 中：`claude mcp add --transport http dam-database https://dam.luhanxin.com/api/database`。调用 `postgres_list_tables` 时传参数：
  ```json
  {
    "connection": {
      "type": "postgres",
      "url": "postgres://user:pass@host:5432/db"
    }
  }
  ```
  每次调用独立连接，仅允许公网远程主机，所有工具只读。
- **MCP 代码目录**：`src/modules/mcp/servers/` 按套件拆分：`blog/`、`github/`、`database/`、`mq/`、`vector/`、`register-config/`；通用 MCP 面板与套件壳层在 `src/modules/mcp/web/components/`；远程连接协议、限流、Streamable HTTP 与幂等运行时在 `@dam/server-kit/mcp/`；GitHub 数据层在 `src/modules/github/`。
- **Blog MCP（`/api/blog`）**：面向站内用户的远程博客管理 MCP，支持标准 MCP Streamable HTTP（无状态 JSON 模式）。
  - **令牌与权限**：登录站点后在 `/account/mcp` 申请令牌（`dam_mcp_...`）。数据库只保存 SHA-256 哈希与可识别前缀，明文仅在创建时返回一次；有效期 1-366 天（30 / 60 / 90 / 180 / 365 天预设或自定义天数，类似 GitHub PAT），可随时撤销并记录最近使用时间。请求头使用 `Authorization: Bearer <token>`（兼容 `X-MCP-Token`）。
  - **PostgreSQL 表**：`mcp_users`（用户权限档案）、`mcp_access_tokens`（令牌 / scopes / 有效期 / 撤销）、`mcp_idempotency_keys`（写操作幂等记录）。首次部署后执行 `pnpm db:push` 建表。
  - **角色与工具矩阵**：站长（GitHub `juwenzhang` 或 `OWNER_EMAILS` / `OWNER_GITHUB_USERNAMES` 配置）自动为 `OWNER`，拥有全部权限与全部工具（`list_posts`、`get_post`、`create_post`、`update_post`、`publish_post`、`delete_post`、`publish_markdown`、`generate_post_cover`、`upload_media`）；其他访客为 `STANDARD`，默认仅 `posts:read`，只能调用 `list_posts` / `get_post` 且仅限已发布文章。站长可在 `/account/mcp` 为用户追加权限；令牌的 `scopes` 只能收窄不能放大。普通用户访问 `tools/list` 时只会看到其令牌可用的工具，调用未授权工具会被拒绝。
  - **审核与可见性（下一阶段迭代）**：新增 `users`、`post_collaborators`、`notifications`、`mcp_access_requests` 表；`Post` 新增 `visibility`（`public` / `private`）、`authorUserId`、审核状态 `PENDING_REVIEW`、审核字段与 `searchText`。新增 MCP 权限 `posts:read_own`（拥有 `posts:write` 时自动附带）与 `posts:review`，新增工具 `submit_for_review`、`list_pending_reviews`、`review_post`、`search_posts`、`get_hot_searches`、`get_writing_prompt`、`create_post_share_link`；`create_post` / `update_post` / `publish_markdown` 支持 `visibility` 与 `collaborators`；非站长作者不能直接发布，提交审核后由站长在 `/settings/manage` 待审核筛选下审核通过或驳回。私有文章仅站长与作者可见，不写入公开 ImageKit、公开缓存、搜索与分享链接。前端新增 `/account/posts` 个人文章管理页、`/account/mcp` 权限申请与审批区、`/blog` 顶部全文/标签/协作者筛选、Header 通知铃铛（轮询 + Redis 未读缓存）与可选 Resend 邮件通知（Resend SDK + 托管模板，`RESEND_API_KEY` / `NOTIFICATION_FROM_EMAIL` / `RESEND_NOTIFICATION_TEMPLATE_ID` / `OWNER_NOTIFICATION_EMAIL`，未配置自动降级仅站内通知，详见 `docs/guides/resend-email.md`）。
  - **幂等性**：所有写工具支持可选 `idempotencyKey`（8-128 字符）。按 `(tokenId, tool, idempotencyKey)` 唯一，24 小时内相同参数重放首次结果，相同键不同参数返回冲突，执行失败删除 pending 记录允许重试；`publishPost` 本身也具备内容寻址幂等快速路径。
  - **文章页 MCP 提示词**：文章渲染卡片与详情页提供 `McpArticleHint` 弹窗：包含令牌申请入口、Claude Code CLI / `.mcp.json` 配置示例，以及按当前账号权限动态展示的可复制提示词（读取文章、写作/更新、发布、删除）。权限由 `getMcpViewerCapabilitiesFn` 只读查询，不写入数据库；未登录或只读账号仅展示读取提示词。
  - **封面生成**：`generate_post_cover` 复用 `cover.server.ts` 的封面链路（OpenRouter 提示词 → imglink.ai → 本地 SVG fallback），自动读取已有文章标题 / 摘要 / 标签 / 正文 / `coverPrompt`，生成 1200×630 WebP 后按内容哈希命名上传到 ImageKit `dam-blog-covers/<slug>` 并登记 `media_assets`；`upload=false` 返回 `dataUrl` 预览，`attachToPost=true` 可写回文章（需要 `posts:write`，已发布文章还需要 `posts:publish`），工具支持 `idempotencyKey`。博客与作品集封面共用 imglink Redis 缓存：`cover:imglink:v1:<sha256(model|width|height|version|prompt)>` 存 WebP Buffer（单条上限 1MB，TTL 默认 7 天，可用 `COVER_CACHE_TTL_SECONDS` 调整）；上游 429 写入 `cover:imglink:cooldown:v1`（60s）冷却并快速降级，本地 fallback 不入缓存，缓存异常不影响主流程。
  - **安全**：`upload_media` 仅支持远程 URL 或 base64（解码后上限 3MB，受平台请求体限制），URL 下载复用现有 SSRF 校验（拒绝本地 / 内网地址与重定向）；`folder` 限制在 `dam-*` 目录下。
  - **客户端配置**：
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
    或在 Claude Code CLI 中：`claude mcp add --transport http dam-blog https://dam.luhanxin.com/api/blog --header "Authorization: Bearer dam_mcp_xxx"`。
- **站点内容（Profile / About / Projects / Experiences）**：`SiteProfile`（表 `site_profile`，单行 `id=1`）、`Project`（表 `projects`，`owner + repo` 唯一，含 `startDate` / `endDate` 项目时间线与 `detailMarkdown` / `detailMarkdownEn` 双语项目详情）与 `Experience`（表 `experiences`，`seedKey` 用于幂等 seed）是站点文案的事实源（默认 seed 位于 `src/modules/site/seed/`、`src/modules/projects/seed/` 与 `src/modules/experience/seed/`）。读取链路为 Redis（`site:profile:v1` / `site:about:v1` / `site:projects:v1` / `site:projects:admin:v1` / `site:experience:v1` / `site:experience:admin:v1`，TTL 300s）→ PostgreSQL → 静态 seed fallback；根路由 loader 通过 `getSiteBootstrapFn` 注入 `SiteContentProvider`，全站客户端组件用 `useSiteProfile()` / `useSiteAbout()` / `useSiteProjects()` / `useSiteExperiences()` 读取，路由 `head` 通过 `siteContentFromMatches(matches)` 生成动态 JSON-LD。写入仅站点主所有者（环境变量 / 默认配置识别的 `luhanxin` 本人，`isPrimaryOwner=true`；通过权限管理提升为站长的用户 `isOwner=true` 但 `isPrimaryOwner=false`）可调用（`updateSiteProfileFn`、`resetSiteProfileFn`、`createProjectFn`、`updateProjectFn`、`deleteProjectFn`、`reorderProjectsFn`、`createExperienceFn`、`updateExperienceFn`、`deleteExperienceFn`、`reorderExperiencesFn`，均 `requirePrimaryOwnerActor()`），成功提交后失效 Redis 缓存并清理 GitHub 仓库进程内缓存。关于页内容保存在 `SiteProfile.aboutContent`（JSON，双语文案 / 研发兴趣 / 技能分组 / 精选项目 / FAQ），由 `src/modules/site/seed/about.seed.ts` 提供 seed，`getSiteBootstrapFn` 并行注入根布局并用 `useSiteAbout()` 消费；仅站点主所有者可调用 `getSiteAboutEditorFn`（编辑页加载）/ `updateSiteAboutFn` / `resetSiteAboutFn`。经历支持工作 / 实习、校园、GitHub 等手工条目（双语字段、亮点、技术栈、关联项目、链接、图片 URL、显隐与排序），项目类经历由 `projects` 表按 `startDate` / `endDate` 自动派生；后台入口 `/settings/manage?tab=experience`，公开经历页与作品集页对主所有者显示管理入口。项目详情 Markdown 由 `getProjectDetailFn` 读取并调用 `renderMarkdownForActor` 安全渲染，在 `/about/projects/github/$owner/$repo` 概览页展示（中英文按当前 locale 回退）；GitHub 个人 login 由 `getGithubIdentity()` 从站点个人资料 `github` URL 解析，组织列表取公开作品集 owner，`listAllRepos` / `safeCall` / GitHub 首页 Profile 函数均使用动态身份。站点 SEO title / description、根布局 author、`llms.txt` 简介 / 身份 / 主题、关于页与简历分享的仓库数（GitHub API 可用时取实时 `publicRepos`，否则回退 `about.reposValue`）均来自站点资料 / 关于页数据；首页 GitHub 统计失败时显示 `—`，不再回退硬编码数字；简历分享 URL 使用 `SITE_URL`；文章缺失作者时回退当前站点个人资料。作品集封面在 `/about/projects/github` 列表 / 详情、`/about/experience` 项目卡片与 `/about` 精选项目展示，`ProjectRepo.coverImage` 由 `seedFallback` 从 DB 项目透传；`updateProject` 在封面变化时清理旧 `media_assets` 与 ImageKit 文件。作品集封面复用主所有者 Server Functions：`uploadProjectCoverFn`（本地图片 / 已生成 dataUrl 上传并裁切为 1200×630 WebP，登记 `media_assets` kind=cover ownerType=project）、`suggestProjectCoverPromptFn`（作品集专用 OpenRouter 提示词模板，失败回退本地提示词）与 `generateProjectCoverPreviewFn`（`cover.server.ts` 中区别于博客的手绘风格的深空樱粉等距插画风格，imglink 失败回退本地封面）。首次部署执行 `pnpm db:push && pnpm db:seed-site` 幂等回填 seed；后台入口为 `/settings/manage?tab=profile`、`/settings/about`、`/settings/manage?tab=projects` 与 `/settings/manage?tab=experience`。
- **照片墙（/about/photos）**：关于页第 4 个页签，包含两类元数据模型：单张照片 `PhotoWallItem`（表 `photo_wall_items`，包含双语标题 / 描述 / alt / 地点、标签、拍摄日期、布局 `auto|square|wide|tall`、胶带色 `accent`、置顶 / 显隐与 `sortOrder`，以及扩展 `metadata` JSON）和照片集 `PhotoSet`（表 `photo_sets`，共享双语标题 / 描述 / 地点、标签、拍摄日期、胶带色、置顶 / 显隐与 `sortOrder`；`photo_wall_items.set_id` 指向所属照片集，组内最多 `PHOTO_SET_MAX_ITEMS`=9 张）。图片由主所有者上传：浏览器端先按最长边 2200 缩放并压缩为 WebP（控制请求体低于 Vercel 4.5MB 上限），服务端再用 sharp 去除 EXIF、最长边压缩到 2200、转 WebP 后上传 ImageKit `/dam-photos/<photoId>/<version>.webp`。创建单张走 `createPhotoFn`；创建照片集走 `createPhotoSetFn` 后由客户端逐张调用 `addPhotoSetItemFn`（失败时调用 `deletePhotoSetFn` 回滚整组）；编辑 / 显隐 / 置顶 / 删除走 `updatePhotoFn` / `updatePhotoSetFn` / `deletePhotoFn` / `deletePhotoSetFn`；排序走 `reorderPhotoSetItemsFn`（组内）与 `reorderPhotoWallEntriesFn`（独立照片与照片集混合排序）；写操作均仅站点主所有者可调用并失效缓存。公开读取走 Redis 缓存 `site:photo-wall:v2`（TTL 300s）→ 并行查询 `photo_sets` 与 `photo_wall_items` → 按 `setId` 分组构建 entries（独立照片 + 照片集，置顶 → `sortOrder` → 拍摄日期 → 创建时间排序，空集合跳过）→ 空列表兜底；删除照片 / 照片集时同步清理 ImageKit 文件（失败仅告警）。页面按图片比例自动决定拼贴占比并提供动态倾斜 / 漂浮动画，照片集以九宫格集合卡片展示，支持标签与年份筛选、随机漫游、管理态编辑 / 显隐 / 置顶 / 排序、弹窗灯箱查看（照片集带缩略图条切换）与整套灯箱编辑。首次部署新增表后执行 `pnpm db:push`。
- **组织仓库（lhx-space）token 策略**：部分组织禁止「有效期 > 366 天的 fine-grained token」访问；如遇到 403 `forbids access via a fine-grained personal access tokens if the token's lifetime is greater than 366 days`，可重新生成一个有效期 ≤ 366 天的 fine-grained token 作为 `GITHUB_ORG_TOKEN`（或使用 Classic token），与个人 `GITHUB_TOKEN` 分开配置。
- 作品集统计只计入自有仓库（**排除 fork**），范围包括个人 GitHub login（从站点个人资料解析，默认 `juwenzhang`）与公开作品集中出现的组织 owner（默认 seed 含 `lhx-space`）的仓库。
- 服务端有内存缓存：仓库概览 30 分钟、仓库信息 5 分钟、活动数据 10 分钟。

## GitHub OAuth 登录配置

本站只提供 **GitHub OAuth** 登录；本地开发直接使用普通 HTTP：`http://localhost:3000`。

### 1. 创建 GitHub OAuth App

1. 登录 GitHub → **Settings** → **Developer settings** → **OAuth Apps** → **New OAuth App**。
2. 填写：
   - **Application name**：如 `DAM Local` / `DAM`
   - **Homepage URL**：本地填 `http://localhost:3000`，线上填 `https://dam.luhanxin.com`
   - **Authorization callback URL**：本地填 `http://localhost:3000/api/auth/github`，线上填 `https://dam.luhanxin.com/api/auth/github`
3. 创建后生成 **Client secret**，把 Client ID 与 Client secret 写入 `.env.local`：
   ```bash
   GITHUB_OAUTH_CLIENT_ID=...
   GITHUB_OAUTH_CLIENT_SECRET=...
   AUTH_SESSION_SECRET=... # 可用 openssl rand -base64 32 生成
   ```
4. 线上（Vercel）同样配置以上环境变量；回调地址与站点域名不一致时，可额外设置 `GITHUB_OAUTH_REDIRECT_URI` 覆盖。

> GitHub OAuth App 只能配置一个 Authorization callback URL；本地、测试与线上同时使用时，建议分别创建 `DAM Local`、`DAM Test` 与 `DAM` 三个 OAuth App，并分别配置各自的 Client ID / Client secret。测试环境回调地址为 `https://test.dam.luhanxin.com/api/auth/github`，变量仅作用于 `test` 分支，详见「测试环境域名（test.dam.luhanxin.com）」。

### 2. 登录流程与权限

- 登录入口 `/sign-in` 只保留「使用 GitHub 登录」；`/sign-up` 会重定向到 `/sign-in`。
- `/api/auth/github` 发起 OAuth 授权并校验 `state`，GitHub 回调后换取 token、读取 GitHub 用户信息与已验证邮箱。
- 登录成功写入签名后的 HttpOnly、SameSite=Lax Cookie `dam_session`（有效期 30 天）；`/api/auth/logout` 退出登录并清除 Cookie。
- 站长识别：GitHub 用户名 `juwenzhang` 或已验证邮箱 `juwenzhangjzh@gmail.com`；可用 `OWNER_GITHUB_USERNAMES`、`OWNER_EMAILS`（逗号分隔）追加。
- 主所有者识别：只有命中上述环境变量 / 默认身份的 `luhanxin` 本人拥有 `isPrimaryOwner=true`，可编辑个人资料、关于页、作品集与经历；通过 `/settings/manage?tab=users` 提升为站长的用户仅在后台文章、分享、用户管理等站长能力上生效，不能修改上述站点个人内容。
- 未登录用户阅读文章详情时，服务端只返回前约一半正文预览并在末尾显示 GitHub 登录提示；登录后返回完整正文。
- 站长可访问 `/blog/new`、`/blog/edit/$slug` 撰写、编辑、导入与发布文章。

## 自定义域名配置（dam.luhanxin.com）

> 完整实操记录、截图对应配置与排障见 `docs/guides/custom-domain.md`。

生产站点固定使用 `https://dam.luhanxin.com`（原 `dam-two-chi.vercel.app` 仅作为 Vercel 默认地址保留）。

### 1. Vercel 添加域名

1. 打开 Vercel Dashboard → 进入 DAM 项目 → **Settings** → **Domains**。
2. 输入 `dam.luhanxin.com` → **Add**。
3. Vercel 会给出需要配置的 DNS 记录，子域名通常为：
   - 类型：`CNAME`
   - 名称 / Host：`dam`
   - 值：Vercel 页面显示的 project-specific CNAME（本项目当前为 `8160b6317ed9e48f.vercel-dns-017.com`，**每次以 Domains 页面实际显示为准**）
   - 注意：不要填旧通用的 `cname.vercel-dns.com`，新项目通常不认，会显示 `Invalid Configuration`。

### 2. 火山引擎云解析 DNS 添加记录

1. 登录火山引擎控制台 → **域名与网站** → **云解析 DNS** → 进入 `luhanxin.com` 的解析设置。
2. 添加记录：
   - 记录类型：`CNAME`
   - 主机记录：`dam`
   - 线路 / 解析线路：默认
   - 记录值：复制 Vercel Domains 页面该条 CNAME 的完整值（本项目当前为 `8160b6317ed9e48f.vercel-dns-017.com`，末尾不加点）
   - TTL：600（或 10 分钟）
3. 保存后等待生效（通常几分钟到几十分钟；可用 `dig dam.luhanxin.com CNAME` 或 `nslookup` 检查）。
4. 回到 Vercel Domains 页面，确认 `dam.luhanxin.com` 显示 **Valid Configuration**；SSL 证书会自动签发。
5. 浏览器访问 `https://dam.luhanxin.com` 验证。

> 若 `luhanxin.com` 的 NS 服务器不在火山引擎，需要到实际托管 DNS 的服务商处添加同样的 CNAME 记录；建议把 DNS 统一托管到火山引擎，便于后续管理。
> 不需要给 `dam` 再添加 A 记录；Vercel 也支持 A 记录 `76.76.21.21`，但子域名优先使用 CNAME。

### 3. 更新站点环境变量并重新部署

1. Vercel 项目 → **Settings** → **Environment Variables** → 新增或修改：
   - Key：`VITE_SITE_URL`
   - Value：`https://dam.luhanxin.com`
   - 勾选 Production（Preview 按需同样填写或留空）
2. 保存后到 **Deployments** 对最新提交执行 **Redeploy**（Vite 环境变量在构建期写入，必须重新构建才生效）。
3. 验证 SSR 输出：
   ```bash
   curl -s https://dam.luhanxin.com/ | grep -E '<title>|canonical|og:image'
   curl -s https://dam.luhanxin.com/robots.txt
   curl -s https://dam.luhanxin.com/sitemap.xml | head
   ```
   期望 `canonical` / `og:image` / sitemap 中的地址均为 `https://dam.luhanxin.com/...`。
4. 之后在 Google Search Console / Bing Webmaster Tools 中添加 `dam.luhanxin.com` 资源并提交 `https://dam.luhanxin.com/sitemap.xml`。

## 测试环境域名（test.dam.luhanxin.com）

`test` 分支绑定测试域名 `https://test.dam.luhanxin.com`，用于在合入 `main` 前验证功能与集成效果；生产域名仍为 `https://dam.luhanxin.com`。

### 1. DNS 与 Vercel 域名

1. 火山引擎云解析 DNS 为 `luhanxin.com` 添加记录：
   - 记录类型：`CNAME`
   - 主机记录：`test.dam`（对应 `test.dam.luhanxin.com`）
   - 记录值：填 Vercel **Settings → Domains** 为该项目显示的 CNAME（当前项目为 `8160b6317ed9e48f.vercel-dns-017.com`，以页面实际显示为准）
   - TTL：`600`（或 10 分钟）
2. Vercel 项目 → **Settings → Domains** → 添加 `test.dam.luhanxin.com` → 将其绑定到 Git 分支 **`test`**（不要绑定 Production 分支）。
3. 等待 Vercel 显示 **Valid Configuration**，SSL 证书自动签发后访问 `https://test.dam.luhanxin.com` 验证。

### 2. 环境变量（限定 `test` 分支 / Preview）

在 Vercel → **Settings → Environment Variables** 为 `test` 分支配置以下变量（使用分支过滤，避免影响 Production）：

- `VITE_SITE_URL=https://test.dam.luhanxin.com`：决定 canonical / og:image / `sitemap.xml` / `robots.txt` / `llms.txt`、邮件与公告链接、MCP 分享链接的站点地址。它是构建期变量，修改后必须重新部署。
- `GITHUB_OAUTH_CLIENT_ID` / `GITHUB_OAUTH_CLIENT_SECRET`：建议新建独立 GitHub OAuth App `DAM Test`：
  - Homepage URL：`https://test.dam.luhanxin.com`
  - Authorization callback URL：`https://test.dam.luhanxin.com/api/auth/github`
  - 把 Client ID / Client Secret（以及可选的独立 `AUTH_SESSION_SECRET`）限定到 `test` 分支。代码会按请求 host 自动拼 `/api/auth/github`（见 `src/modules/auth/infrastructure/github-oauth.server.ts`），无需修改代码；如显式设置 `GITHUB_OAUTH_REDIRECT_URI` 也必须与 OAuth App 回调一致。GitHub OAuth App 只能配置一个回调地址，不要直接改生产 OAuth App 的回调，否则会影响 `https://dam.luhanxin.com` 登录。
- `COLLAB_WS_URL`：默认沿用现有 Railway 协作服务地址即可；如果测试域名要反代 `/collab`，再改为对应的 `wss://test.dam.luhanxin.com/collab` 并配置代理。
- 其他服务（数据库 / Redis / ImageKit / Resend）：建议为 `test` 分支配置独立测试环境，至少确认不会污染生产数据或误发真实邮件。若测试环境发送邮件，`NOTIFICATION_FROM_EMAIL` 必须使用 Resend 已验证域名的发件地址（可沿用 `notifications@dam.luhanxin.com`）；Railway Worker 侧也要把 `VITE_SITE_URL` 设为 `https://test.dam.luhanxin.com`（或使用独立测试 Worker），否则邮件里的站点链接仍可能指向生产域名。
- `test` 分支推送不会触发 `release-announcement.yml`（仅 `main` 的 CI 成功后触发）与 `outbox-cron.yml`（默认分支定时任务指向生产域名）；如需在测试环境验证这些流程，请手动触发并注意其 `SITE_URL` 默认值。

### 3. 验证

```bash
curl -s https://test.dam.luhanxin.com/ | grep -E '<title>|canonical|og:image'
curl -s https://test.dam.luhanxin.com/robots.txt
curl -s https://test.dam.luhanxin.com/sitemap.xml | head
```

期望 canonical / og:image / sitemap 中的地址均为 `https://test.dam.luhanxin.com/...`；访问 `/sign-in` 使用 GitHub 登录后应回到测试域名对应页面。

## SEO / GEO 与路由体验约定

- 新增页面：用 `src/lib/seo.ts` 的 `pageHead()` 输出唯一 title / description / canonical / OG / Twitter / JSON-LD；具体清单和 JSON-LD 映射见 `docs/guides/seo-geo.md`。
- 异步路由：`loader` 写在 `head` 之前；配置 `pendingComponent`（复用 `src/components/layout/RouteStates.tsx` 的骨架屏或新增）；不存在资源在 loader 中 `throw notFound()` 以返回 404 状态码。
- 错误兜底：`src/router.tsx` 已配置全局 `RouteError` / `PageSkeleton` / `RouteNotFound`。
- 预加载：站点默认 `defaultPreload: "intent"` + `defaultPreloadStaleTime: 30_000`；新增内部 `<Link>` 显式加 `preload="intent"`。
- 站点文件：`/robots.txt`、`/sitemap.xml`、`/llms.txt` 是服务端路由，改静态页面清单时同步更新 `src/routes/sitemap[.]xml.ts` 与 `src/routes/llms[.]txt.ts`。
- 验证流程：`pnpm exec tsc --noEmit` → Biome → `pnpm build` → `pnpm preview` 后 curl 检查 SSR head、404 状态码与上述三个站点路由（详见 `docs/guides/seo-geo.md` 第 6 节）。
- 线上配置：Vercel 环境变量里按分支设置 `VITE_SITE_URL`（Production 为 `https://dam.luhanxin.com`，`test` 分支为 `https://test.dam.luhanxin.com`）；上线后用 Search Console 提交 sitemap，并用 Schema Validator / 社交调试工具检查。

## 排查

- 如果存在 package-lock.json，删除后重新 pnpm install
- 密钥缺失时使用 mock 数据 / 空状态降级
- 作品集图表显示「暂无数据」：先检查 `GITHUB_TOKEN` 是否已配置并重启 dev server；再看是否触发 GitHub 限流
- canonical / og:image 域名不对：检查 `VITE_SITE_URL` 是否配置并重新构建部署
- 新增路由后类型提示 `loaderData` 为 `undefined`：确认 `loader` 写在 `head` 之前，并重新执行 `pnpm build` 刷新 `routeTree.gen.ts`
- 生产环境内容读取失败：不要在 Server Function 里用 `fs.readFile` 读 `src/data` 相对路径，改用 Vite `import.meta.glob` 构建期内联（Markdown 解析见 `src/modules/blog/infrastructure/markdown.server.ts`）

- **API Key 与 `/api/v1` 写接口**：登录后在 `/account/mcp/api-keys` 创建限时 API Key（`dam_key_...`，数据库只保存 SHA-256 哈希与前缀，明文只返回一次；普通用户可选 scope 不超过自身 MCP 授权，站长可选择全部 scope），并可对有效 Key 编辑名称与权限（Token 不变；新增权限不能超过当前操作者可授予范围；通过 API Key 自身调用管理接口需 `api-keys:write`，且只能授予该 Key 自身已有的 scope，不能自我提权）。`/api/v1` 支持 `Authorization: Bearer <key>` 或 `X-API-Key`，也可继续使用 Cookie 登录态；`GET /api/v1/me` 返回当前 Actor 与 scopes。
  - API Key 管理：`GET /api/v1/api-keys`（`api-keys:read`）、`POST /api/v1/api-keys`（`api-keys:write`）、`PATCH /api/v1/api-keys/$id`（修改名称 / scopes，`api-keys:write`，仅有效 Key，已撤销或已过期返回 400）、`DELETE /api/v1/api-keys/$id`（撤销，`api-keys:write`）。
  - 文章：`GET /api/v1/posts`（公开列表，`mine=true` 时列出自己的文章，需 `posts:read_own`）、`POST /api/v1/posts`（创建/upsert，`posts:write`；发布需 `posts:publish`）、`GET /api/v1/posts/$slug`（`source=true` 返回可编辑 Markdown 原文，仅作者 / 站长 / `posts:read_own` / `posts:read_draft`）、`PATCH /api/v1/posts/$slug`（局部更新，`posts:write`；目标发布需 `posts:publish`）、`DELETE /api/v1/posts/$slug`（`posts:delete`）。
  - 审核：`GET /api/v1/reviews`（待审核列表，`posts:review`）、`POST /api/v1/reviews`（`action: "submit" | "approve" | "reject"`，提交需 `posts:write`，审核需 `posts:review`）。
  - 媒体：`POST /api/v1/media`（`multipart/form-data`：`file`、`folder`、可选 `fileName` / `tags` / `ownerType` / `ownerId` / `kind` / `description`，需 `media:write`，文件最大 4MB，目录限制在 `dam-*`）。
  - 作品集与站点：`POST /api/v1/projects`、`PUT/DELETE /api/v1/projects/$id`（仅站点主所有者，`projects:write`）；`PATCH /api/v1/site`（body 可选 `profile` / `about`，仅站点主所有者，`site:write`）。
  - 通知：`GET /api/v1/notifications`（`notifications:read`）、`PATCH /api/v1/notifications/$id`（单条已读，`notifications:write`）、`POST /api/v1/notifications/read-all`（全部已读，`notifications:write`）。
  - 公告 / 上线通知（仅站长）：`GET /api/v1/announcements`（`announcements:read`，支持 `status`、`limit`）、`POST /api/v1/announcements`（创建草稿 `announcements:write`；`mode: "publish"` 需额外 `announcements:send`，重复 `dedupeKey` 返回已有记录且 `deduped=true`）、`GET/PATCH/DELETE /api/v1/announcements/$id`（读需 `announcements:read`，改 / 删需 `announcements:write`）、`POST /api/v1/announcements/$id/send`（立即发送或传 `scheduledAt` 定时，`announcements:send`）、`POST /api/v1/announcements/$id/send-test`（测试邮件，`announcements:send`）、`POST /api/v1/announcements/$id/cancel`（取消定时，`announcements:write`）、`GET /api/v1/announcements/$id/recipients`（收件人投递明细，`announcements:read`）。
  - 用户管理：`GET /api/v1/users`（站长，`users:read`）、`PATCH /api/v1/users/$id`（修改角色，站长，`users:write`）。
  - GitHub：`GET /api/v1/github/projects`、`GET /api/v1/github/repos/$owner/$repo`、`GET /api/v1/github/repos/$owner/$repo/commits`、`GET /api/v1/github/repos/$owner/$repo/commits/$sha`、`GET /api/v1/github/repos/$owner/$repo/activity`、`GET /api/v1/github/repos/$owner/$repo/readme?lang=en|zh`、`GET /api/v1/github/repos/$owner/$repo/code?path=...`、`GET /api/v1/github/language-stats`（只读公开作品集仓库，API Key 需 `github:read`；仅允许访问作品集中展示的仓库。封面生成与 Markdown 渲染暂不单独 REST 化，继续通过 MCP blog 工具 / 文章接口使用）。
  - 文档：`/api-docs` 站点页面（Swagger UI，随站点明暗主题适配 + 获取 API Key 入口）、`GET /api/v1/openapi.json`（OpenAPI 3.1 文档）。
  - 限流：`/api/v1` 统一由 `@dam/server-kit/http/api-rate-limit.server.ts` 做分层固定窗口限流——API Key 120/min、`dam_session` Cookie 会话 120/min、匿名设备指纹 40/min；全局兜底为 IP + 设备指纹 300/min 与纯 IP 900/min。设备指纹由 IP、User-Agent、Accept-Language、Client Hints 以及可选的 `X-Device-Fingerprint` / `X-Device-Id` 请求头（客户端稳定设备标识）组成，全部只做 SHA-256 哈希、不落库不写日志；客户端自报字段可伪造，仅用于抬高刷接口成本，不替代鉴权，且始终叠加纯 IP 上限。写操作权重高于读操作，媒体上传权重更高；Redis Lua 原子计数，Redis 不可用时降级为进程内内存桶；超限返回 `429 rate_limited` 与 `Retry-After` / `X-RateLimit-*`。
  - scope 列表：`posts:read`、`posts:read_own`、`posts:write`、`posts:publish`、`posts:delete`、`posts:read_draft`、`posts:review`、`media:write`、`projects:read`、`projects:write`、`site:read`、`site:write`、`experiences:read`、`experiences:write`、`share:read`、`share:write`、`notifications:read`、`notifications:write`、`announcements:read`、`announcements:write`、`announcements:send`、`api-keys:read`、`api-keys:write`、`github:read`、`users:read`、`users:write`。新增 `api_keys` 表后需执行 `pnpm db:push`。
- **通知 Outbox 与邮件 Provider**：`createNotification` 在同一 PostgreSQL 事务内写入 `notifications` 与 `outbox_events`（类型 `notification.email`），创建后尽力即时触发，失败按指数退避重试；事件耗尽重试进入 `FAILED` 后，worker / cron 会按冷却时间（`OUTBOX_RETRY_COOLDOWN_MS`，默认 10 分钟）、最大恢复轮数（`OUTBOX_MAX_RECOVERY_ATTEMPTS`，默认 3）与最长窗口（`OUTBOX_RECOVERY_MAX_AGE_MS`，默认 24 小时）自动重新入队补发；非法 payload 与 Resend 不可重试 4xx（408/429/5xx 以外）标记 `permanent_failure`，不进入自动补发。worker 入口为 `pnpm outbox:worker`（周期性维护）、`pnpm outbox:process` 与 `GET/POST /api/internal/outbox`（需 `CRON_SECRET`；补偿由 `.github/workflows/outbox-cron.yml` 每 5 分钟调用，GitHub 仓库需配置 Actions secret `CRON_SECRET` 与可选变量 `SITE_URL`，默认 `https://dam.luhanxin.com`；Vercel 不再承担 Cron）。邮件发送只依赖 `@dam/server-kit/mail` 的 `MailProvider` 契约（当前实现 Resend，缺少 `RESEND_API_KEY` / `NOTIFICATION_FROM_EMAIL` 时自动跳过）；站内通知复用同一个 `dam-notification` Resend 模板，由 `TYPE_META` 切换文案与配色。当前触发事件：`POST_SUBMITTED`、`POST_APPROVED`、`POST_REJECTED`、`PERMISSION_REQUESTED`、`PERMISSION_APPROVED`、`PERMISSION_REJECTED`、`USER_REGISTERED`（首次 GitHub 登录创建站点账号）、`USER_ROLE_CHANGED`（站长修改站点角色）、`PERMISSION_UPDATED`（站长直接调整 MCP 权限或启停访问）、`POST_COLLABORATOR_INVITED`（邀请文章协作者），以及公告写入的 `ANNOUNCEMENT` / `RELEASE_UPDATE`（站内通知不重复入邮件 Outbox，邮件走独立 `announcement.email` 事件与 `dam-announcement` 模板）。新增 `outbox_events` 表、`post_collab_documents` 表、通知类型枚举，或 `outbox_events.recovery_attempts` / `permanent_failure` 字段后需执行 `pnpm db:push`。
- **通知消息 / 公告**：`announcements` 与 `announcement_recipients` 表存储公告草稿与逐收件人投递明细，`Announcement` 状态为 draft → scheduled → sending → sent / failed / cancelled；发送时由 `src/modules/notifications/application/announcement.service.server.ts` 解析收件人范围（all / owners / logins / emails，emails 支持站外邮箱）、写入站内 `Notification`（按 `announcement:<id>:<userId>` 去重）并为每个邮箱收件人写入 `announcement.email` Outbox 事件（`@dam/notifications/announcement.server.ts` 投递并回写计数）；`/api/internal/outbox` 每次还会调用 `dispatchDueAnnouncements()` 派发到期的定时公告；长时间停留在 `sending` 的公告会按 `ANNOUNCEMENT_SENDING_STALE_MS`（默认 15 分钟）对账，遗留 `pending` 收件人标记为 `failed` 并刷新状态；站点管理面板可对失败 / 部分失败公告点击「重试失败」重新入队失败邮件事件（无历史事件时重新派发未送达收件人）。站点管理入口为 `/settings/manage?tab=announcements`，MCP 套件为 `/api/announcements`，GitHub 工作流 `.github/workflows/release-announcement.yml` 在 `main` 分支 CI 成功后汇总提交自动发送上线通知（站内通知 + 邮件，secret `DAM_ANNOUNCEMENT_API_KEY` 需含 `announcements:send`；默认自动发送，仓库变量 `RELEASE_ANNOUNCEMENT_AUTO_SEND=false` 时仅生成草稿）。公告正文由服务端 Markdown 管线渲染并 sanitize 后传给 Resend 模板，模板配置见 `docs/guides/resend-email.md`。
- **Railway 常驻服务**：`packages/collab`（Hocuspocus，`pnpm collab:server`）与 `packages/worker`（Outbox 轮询，`pnpm outbox:worker`）为 pnpm workspace 独立包，只依赖 `@dam/*` 包与第三方运行时，统一由 tsdown 打包为 `dist/index.mjs`（`deps.alwaysBundle` 打包 `@dam/*` 源码，不再 alias 根 `src`）；共享包与分层约定见 `docs/architecture/workspace-packages.md` 与 `packages/*/README.md`；编辑器已通过 `@hocuspocus/provider` 接入 Yjs 实时协作（远程光标、在线状态、初始快照种子、令牌自动刷新、IndexedDB 离线合并），协同连接时关闭 Server Function 自动保存、改由手动保存 / 发布落库。部署方式、环境变量与鉴权链路见 `docs/guides/railway-services.md`；MQ 暂不接入，共享 Redis 仍用 Upstash。
- **本地一键开发环境**：根目录 `docker-compose.yml` 可启动 PostgreSQL + Redis + migrate + Web + Collab + Worker + Caddy，提供 `https://dam.luhanxin.com` 与 `wss://dam.luhanxin.com/collab`；另支持宿主机热更新与 Vite + mkcert 直连 HTTPS，详见 `docs/guides/local-docker.md`。
- **用户管理**：站长在 `/settings/manage?tab=users` 查看站点用户与 MCP 档案摘要，可修改站点角色（`owner` / `user`），角色变更会同步 `mcp_users.role`；不能修改自己的角色，至少保留一个站长。数据库中提升为 `OWNER` 的用户会在 `getRequestActor` / `getViewerFn` 中识别为站长，并保留其角色不被后续登录同步覆盖。
- **搜索相关度与热词**：`searchPublicPosts` 支持关键词 / 标签 / 协作者组合筛选，并在服务端通过 `scorePostRelevance` 按标题 > 标签 > 摘要 > slug > 正文出现次数加权排序；`/blog` 前端按需调用 `searchPostsFn` 局部刷新结果（不触发路由 loader），并通过 `history.replaceState` 静默同步 URL。搜索热词存入 `blog_search_terms`（PG upsert 原子计数），读取走 Redis 短缓存 `blog:hot-searches:s1`（TTL 60s，写入后失效），MCP 通过 `search_posts` / `get_hot_searches` 暴露；新增表后需执行 `pnpm db:push` 并重启本地 dev server 以刷新 Prisma Client。

- **文章写作提示词与分享链接 MCP**：`get_writing_prompt` 返回技术博客文章写作规范（不绑定具体项目，可通过可选 `project` 参数传入项目背景，通过 `style` 选择风格：`blog` 为读者友好博客，`deep` 为深度复盘且为默认值；两者均包含 frontmatter、真实代码、验证、发布与分享流程），实现在 `src/modules/mcp/servers/blog/writing-guide.ts`；`create_post_share_link` 为公开已发布文章生成限时分享链接（支持 `maxUses` 1-100、`expiresInDays` 1-30、`idempotencyKey`），返回 path / url / 剩余次数 / 过期时间。分享令牌消费已改为按访客 Cookie 去重（`dam_share_<hash>`，HttpOnly、SameSite=Lax、path=/）并忽略爬虫 UA 与 prefetch/preview 请求，同一访客刷新不重复扣减。
