<p align="center">
  <img src="https://ik.imagekit.io/sy7f7ktnd/dam-projects/covers/dam.webp?updatedAt=1797791829324" alt="DAM — Personal Dev Hub" width="100%" />
</p>

<h1 align="center">DAM · Personal Dev Hub</h1>

<p align="center">
  个人博客 / 作品集 / 工作与实习经历 / MCP 工具集市的数字枢纽
</p>

<p align="center">
  <a href="https://dam.luhanxin.com">🌐 dam.luhanxin.com</a>
  ·
  <a href="https://dam.luhanxin.com/blog">📝 博客</a>
  ·
  <a href="https://dam.luhanxin.com/projects/mcp">🧩 MCP Market</a>
</p>

---

## ✨ 项目简介

**DAM** 是 luhanxin（GitHub：`juwenzhang`）的个人数字枢纽，基于 **TanStack Start** 构建，围绕「内容 + 作品 + 经历 + 工具能力」打造一个可长期演进的 Headless DAM（Digital Asset Management）个人开发中枢。

它不只是一个静态博客，而是一套完整的个人内容平台：

- 📝 **博客系统**：Markdown 写作、站长工作台、草稿 / 审核 / 发布、公开 / 私有可见性、协作者、全文搜索与相关度排序、搜索热词、限时分享链接
- 👥 **多用户协作**：GitHub OAuth 登录、统一用户表、文章协作者、权限申请与站长审批、站内通知 + 邮件通知
- 🧩 **MCP 能力**：项目内提供 `/api/blog` 远程 MCP 与 GitHub / Database / MQ / Vector / Register & Config 工具套件
- 🗂️ **作品集**：GitHub 仓库动态元数据、提交记录、代码浏览、README / 中文 README、Material Icons 图标库
- 💼 **经历时间线**：工作、实习、校园、项目、GitHub 经历统一展示与类型筛选
- 🌍 **双语与 SEO/GEO**：Paraglide `zh-CN` / `en`、SSR、canonical、Open Graph、JSON-LD、sitemap、robots、llms.txt

---

## 🧱 技术栈

| 领域             | 选型                                                               |
| ---------------- | ------------------------------------------------------------------ |
| 框架             | TanStack Start + TanStack Router（file-router）+ TanStack Query    |
| 服务端           | TanStack Start Server Functions + 服务端路由                       |
| UI               | React 19 + Tailwind CSS v4 + Shadcn/Radix + Lucide Icons           |
| 编译器           | React Compiler                                                     |
| 代码质量         | Biome（lint / format）+ TypeScript                                 |
| 数据库（事实源） | PostgreSQL（Prisma 7）                                             |
| 读模型           | MongoDB Atlas（`post_documents` 渲染后的 HTML / TOC / 原文）       |
| 缓存             | Redis（Upstash / ioredis）：版本化博客缓存、热词缓存、通知未读缓存 |
| 媒体存储         | ImageKit（图片 / 封面 / Markdown 原始文件 / CDN 变换）             |
| 搜索             | PostgreSQL `searchText` + 相关度加权排序 + 搜索热词（PG + Redis）  |
| 通知             | 站内通知表 + Header 铃铛轮询 + Resend 邮件（可降级）               |
| 鉴权             | GitHub OAuth（自建签名会话 Cookie）+ 站内 MCP 限时令牌             |
| MCP              | `@modelcontextprotocol/sdk`（Streamable HTTP / JSON-RPC）          |
| 国际化           | Paraglide JS（`zh-CN` 默认 + `en`）                                |
| 部署             | Vercel                                                             |

---

## 🏗️ 架构总览

```text
浏览器 / MCP 客户端
   │
   ├─ 页面 SSR / CSR（TanStack Start + TanStack Router + Paraglide）
   ├─ Server Functions（createServerFn）—— 默认数据访问层
   ├─ 远程 MCP 端点：
   │    ├─ /api/blog            站内用户令牌 + 工具级权限 + 幂等写操作
   │    ├─ /api/github          GitHub 仓库 / 提交 / README / 代码查询
   │    ├─ /api/database        PostgreSQL / MySQL / SQL Server / MongoDB / Redis 等只读探索
   │    ├─ /api/mq              Kafka / RabbitMQ / Pulsar / MQTT 只读探索
   │    ├─ /api/vector          Qdrant / Milvus / Weaviate / ChromaDB / Neo4j 只读探索
   │    └─ /api/register-config etcd / ZooKeeper / Nacos / Consul 只读探索
   │
   ▼
PostgreSQL（事实源）── Redis（派生缓存）── MongoDB（读模型）── ImageKit（媒体与公开 Markdown）
```

### 数据职责边界

| 存储           | 负责内容                                                                                 | 关键设计                                                         |
| -------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| **PostgreSQL** | 文章元数据、翻译、标签、版本、用户、协作者、通知、权限申请、MCP 令牌、幂等记录、搜索热词 | 唯一事实源；Prisma 事务；唯一约束兜底幂等                        |
| **Redis**      | 博客列表 / 详情缓存、`blog:version`、搜索热词缓存、通知未读数                            | `blog:version` + `BLOG_CACHE_SCHEMA` 版本化失效；失败自动回源 PG |
| **MongoDB**    | `post_documents`：渲染后的 HTML、TOC、`sourceMarkdown`、meta                             | 读模型，不可用时回源 ImageKit / PG                               |
| **ImageKit**   | 图片、封面、公开文章的 `.md` 原始文件、CDN 变换                                          | 私有文章不上传公开 CDN；`dam-*` 目录约定                         |

---

## 🚀 核心功能

### 1. 博客系统

- **发布入口**
  - 站长工作台：`/blog/new`、`/blog/edit/$slug`
  - 个人文章管理：`/account/posts`
  - 命令行：`pnpm blog:publish <file.md> [--draft]`
  - MCP：`publish_markdown` / `create_post` / `update_post` / `submit_for_review`
- **内容状态**：`DRAFT` / `PENDING_REVIEW` / `PUBLISHED` / `ARCHIVED`
- **可见性**：`PUBLIC`（所有用户可见，未登录保留正文预览限制）/ `PRIVATE`（仅站长与作者可见）
- **协作者**：`post_collaborators` 关联统一用户表，列表卡片与详情页顶部展示头像、名字、角色
- **审核流**：非站长作者发布需提交审核；站长在 `/settings/manage` 的「待审核」筛选下通过 / 驳回，结果通过站内通知 + 邮件通知作者
- **搜索**
  - `/blog` 顶部筛选栏：全文关键词、Tag、协作者组合筛选
  - 纯客户端局部更新（不写 URL、不整页刷新、输入框不失焦）
  - 服务端按相关度加权排序：标题 > 标签 > 摘要 > slug > 正文出现次数
  - 搜索热词：`blog_search_terms` 统计 + Redis 短缓存 + 点击热词直接检索
- **分享链接**
  - 站内登录用户可生成限时分享令牌（默认 10 位未登录访客、7 天有效）
  - 按访客 Cookie 去重，刷新 / 重复打开不重复扣减；忽略爬虫与预取请求
  - 私有 / 草稿文章不可分享
- **缓存一致性**
  - `blog:version` 递增触发全站博客缓存失效
  - `BLOG_CACHE_SCHEMA` 结构版本升级自动隔离旧缓存
  - 发布 / 审核 / 可见性 / 协作者变更都会递增版本并同步 MongoDB 读模型

### 2. 多用户、权限与通知

- GitHub OAuth 登录，统一 `users` 表保存头像、邮箱、角色
- MCP 角色：`OWNER`（站长全部权限）/ `STANDARD`（普通访客只读已发布文章）
- 站内权限申请：访客在 `/account/mcp/permissions` 提交申请与理由，站长审批后权限立即生效
- 站内通知：Header 铃铛 + 未读数（60s 轮询 + Redis 未读缓存）
- 邮件通知：Resend 官方 Node SDK + Resend 托管模板，代码只传模板变量；未配置 `RESEND_API_KEY` 时自动跳过，站内通知不受影响
- 触发事件：文章提交审核、审核通过 / 驳回、权限申请、权限审批结果

### 3. Blog MCP（`/api/blog`）

站内用户可在 `/account/mcp/tokens` 申请限时令牌（`dam_mcp_...`，1-366 天，可撤销，仅保存 SHA-256 哈希），通过 `Authorization: Bearer <token>` 调用。

#### 权限模型

| 权限               | 说明                                                                |
| ------------------ | ------------------------------------------------------------------- |
| `posts:read`       | 读取已发布公开文章、搜索、获取写作提示词、生成分享链接              |
| `posts:read_own`   | 读取自己的草稿 / 待审核 / 私有文章（拥有 `posts:write` 时自动附带） |
| `posts:read_draft` | 读取全部后台文章数据（站长）                                        |
| `posts:write`      | 创建 / 编辑自己的草稿、协作者、提交审核、上传配图                   |
| `posts:publish`    | 直接发布 / 审核通过（站长）                                         |
| `posts:review`     | 审核文章（站长 / 指定审核人）                                       |
| `posts:delete`     | 删除文章（站长；作者可删除自己的草稿 / 私有文章）                   |
| `media:write`      | 生成文章封面 / 上传媒体到 ImageKit                                  |

#### 工具列表（16 个）

- **读取 / 搜索**：`list_posts`、`get_post`、`search_posts`、`get_hot_searches`
- **写作辅助**：`get_writing_prompt`、`create_post_share_link`
- **写作 / 编辑**：`create_post`、`update_post`、`publish_markdown`
- **审核**：`submit_for_review`、`list_pending_reviews`、`review_post`
- **发布 / 删除**：`publish_post`、`delete_post`
- **媒体 / 封面**：`generate_post_cover`（自动沿用文章信息生成 1200×630 WebP 封面并上传 ImageKit，支持预览与写回文章）、`upload_media`

#### 幂等性

所有写工具支持可选 `idempotencyKey`（8-128 字符）：

- 按 `(tokenId, tool, idempotencyKey)` 唯一，24 小时内相同参数重放首次结果；
- 相同 key 不同参数返回冲突；
- 执行失败删除 pending 记录，允许原 key 重试；
- 通知 / 审核 / 分享令牌均有 `dedupeKey` / 唯一约束兜底。

#### 客户端配置

```json
{
  "mcpServers": {
    "dam-blog": {
      "type": "http",
      "url": "https://dam.luhanxin.com/api/blog",
      "headers": {
        "Authorization": "Bearer dam_mcp_your_token"
      }
    }
  }
}
```

```bash
claude mcp add --transport http dam-blog https://dam.luhanxin.com/api/blog \
  --header "Authorization: Bearer dam_mcp_your_token"
```

### 4. MCP Market 与其它套件

站点 `/projects/mcp` 提供 6 套远程 MCP Playground：

- **Blog MCP**（`/projects/mcp/blog`）：站内文章写作与内容管理（搜索/热词、写作提示词、封面生成、创建/更新/发布/审核、媒体上传、分享链接，使用站内限时令牌鉴权）
- GitHub MCP（客户端自带 Token，仓库 / 提交 / diff / README / 代码 / 语言统计）
- Database MCP（PostgreSQL / MySQL / MariaDB / SQL Server / MongoDB / Redis / Elasticsearch / ClickHouse 只读）
- MQ MCP（Kafka / RabbitMQ / Pulsar / MQTT 只读）
- Vector MCP（Qdrant / Milvus / Weaviate / ChromaDB / Neo4j 只读）
- Register & Config MCP（etcd / ZooKeeper / Nacos / Consul 只读）

远程套件均支持标准 MCP Streamable HTTP，连接信息随 `arguments.connection` 动态传入，并做 SSRF 防护与只读守卫。

### 5. 作品集与经历

- **作品集**：`/projects/github` 仓库动态元数据（清单来自 PostgreSQL，可在 `/settings/manage?tab=projects` 在线增删改 / 排序 / 显隐；封面支持本地上传自动裁切 1200×630 WebP 入 ImageKit，也支持针对作品集风格的 AI 提示词 + 封面预览生成后上传；封面会展示在 `/projects/github` 列表与项目详情、`/about` 精选项目与 `/experience` 项目经历卡片，无封面时沿用原卡片样式，替换封面会清理旧托管文件）、语言占比、活跃度图表、提交记录、代码浏览、README / 中文 README
- **Material Icons**：`/projects/material-icons` 图标库
- **工作与实习经历**：`/experience` 合并页，支持类型筛选；旧 `/work`、`/internship` 307 重定向
- **关于页**：`/about` 个人信息、技术栈、FAQ、Person JSON-LD（个人资料来自 PostgreSQL，可在 `/settings/manage?tab=profile` 编辑；关于页双语简介、研发兴趣、技术能力分组、精选项目、自定义 FAQ 可在 `/settings/about` 在线编辑）

---

## 📁 目录结构

```text
src/
├─ routes/                    TanStack Router 文件路由
│  ├─ blog/                   博客列表 / 详情 / 写作 / 管理 / 编辑
│  ├─ account/
│  │  ├─ posts.tsx            我的文章管理
│  │  └─ mcp/                 MCP 令牌与权限申请（tabs 子路由）
│  ├─ projects/               作品集 / GitHub / Material Icons / MCP Market
│  ├─ share/$token.tsx        文章限时分享页
│  ├─ api/(mcp)/              远程 MCP 端点（blog / github / database / mq / vector / register-config）
│  ├─ api/auth/               GitHub OAuth 回调 / 登出
│  ├─ sitemap.xml / robots / llms.txt
│  └─ __root.tsx / about / experience / sign-in
├─ features/
│  ├─ blog/                   文章发布、读取、搜索、分享、审核、MCP 工具与权限
│  │  ├─ publish.server.ts    发布 / 草稿 / 待审核 / 私有发布主链路
│  │  ├─ repository.ts        博客读取链路（Redis → PG + Mongo → ImageKit）
│  │  ├─ search.server.ts     搜索过滤 + 相关度排序
│  │  ├─ search-terms.server.ts 搜索热词统计与 Redis 缓存
│  │  ├─ review.server.ts     提交审核 / 审核通过 / 驳回
│  │  ├─ share.server.ts      分享令牌创建与访客去重消费
│  │  ├─ mcp/                 Blog MCP 权限、令牌、幂等、工具执行、写作提示词
│  │  └─ components.tsx / toc.tsx / mcp-hint.tsx 等 UI 组件
│  ├─ notifications/          站内通知、Resend 邮件模板与发送
│  ├─ users/                  统一站点用户 helpers
│  ├─ auth/                   GitHub OAuth / 会话 / Viewer
│  ├─ media/                  ImageKit、封面生成、MongoDB、Redis
│  ├─ projects/               作品集数据、GitHub MCP 与远程 MCP 套件
│  ├─ site/                   个人资料 / 关于页 / 作品集 DB 服务、根布局注入与站长管理面板
│  ├─ experience/             经历数据模型与展示
│  └─ github/                 GitHub 统计与贡献图
├─ components/                layout / ui / auth / decor
├─ lib/                       prisma / seo / date / locale / utils
├─ data/                      profile / projects（seed + fallback）/ experience / material icons
├─ generated/prisma/          Prisma Client 生成产物（不手改）
├─ paraglide/                 Paraglide 生成产物（不手改）
└─ server.ts / router.tsx     TanStack Start 入口与路由实例
```

---

## 🚀 快速开始

### 环境要求

- Node.js ≥ 22（建议与 `@types/node` 一致）
- pnpm ≥ 9（强制 pnpm，禁止 package-lock / yarn.lock）

### 本地启动

```bash
# 1. 安装依赖
pnpm install

# 2. 复制环境变量模板并填写
cp .env.example .env.local

# 3. 同步数据库 schema（Prisma）
pnpm db:push

# 4. 回填历史数据（幂等，可重复执行）
pnpm db:backfill

# 5. 启动开发服务器
pnpm dev
```

访问 `http://localhost:3000`。

### 工作流与提交规范

- 首次克隆后执行 `pnpm prepare` 安装 Husky 钩子：`pre-commit` 运行 `lint-staged`，`commit-msg` 运行 `commitlint`。
- 提交信息遵循 Conventional Commits，例如 `feat: ...`、`fix: ...`、`docs: ...`、`refactor: ...`、`chore: ...`。
- 代码 / JSON / CSS 使用 Biome；Markdown / MDX 使用 Prettier；中英文混排文档使用 cspell 检查拼写。
- 配置文件：`biome.json`、`.prettierrc.json`、`cspell.json`、`commitlint.config.mjs`、`lint-staged.config.mjs`、`.editorconfig`、`.npmrc`、`.nrmrc`。

### 本地 HTTPS 域名开发（可选）

仓库提供 `caddy/Caddyfile` 与 `pnpm dev:domain`，可通过 Docker Caddy + hosts 在本地使用 `https://dam.luhanxin.com` 调试 OAuth 与 Secure Cookie，详见 `caddy/Caddyfile` 注释。

### 环境变量分组

完整模板见 `.env.example`，主要分组：

| 分组         | 变量                                                                                                                                          |
| ------------ | --------------------------------------------------------------------------------------------------------------------------------------------- |
| ImageKit     | `IMAGEKIT_PUBLIC_KEY`、`IMAGEKIT_PRIVATE_KEY`、`IMAGEKIT_URL_ENDPOINT`、`VITE_IMAGEKIT_URL_ENDPOINT`                                          |
| 封面生成     | `IMGLINK_API_KEY`、`OPENROUTER_API_KEY`、`OPENROUTER_COVER_PROMPT_MODEL`、`COVER_CACHE_TTL_SECONDS`（可选，Redis 封面缓存 TTL 秒，默认 7 天） |
| GitHub       | `GITHUB_TOKEN`、`GITHUB_ORG_TOKEN`                                                                                                            |
| PostgreSQL   | `POSTGRES_PRISMA_URL` / `POSTGRES_URL` / `POSTGRES_URL_NON_POOLING` 等                                                                        |
| MongoDB      | `MONGODB_URI`                                                                                                                                 |
| Redis        | `REDIS_URL`                                                                                                                                   |
| GitHub OAuth | `GITHUB_OAUTH_CLIENT_ID`、`GITHUB_OAUTH_CLIENT_SECRET`、`AUTH_SESSION_SECRET`                                                                 |
| 站点         | `VITE_SITE_URL`（公开站点地址，不是密钥）                                                                                                     |
| 通知邮件     | `RESEND_API_KEY`、`NOTIFICATION_FROM_EMAIL`、`RESEND_NOTIFICATION_TEMPLATE_ID`、`OWNER_NOTIFICATION_EMAIL`                                    |

> 密钥只放服务端环境变量，前端不可见；除 `VITE_SITE_URL` / 公开 Supabase 变量外，禁止使用 `VITE_` 前缀。

---

## 🛠️ 常用命令

| 命令                                                   | 说明                                                                    |
| ------------------------------------------------------ | ----------------------------------------------------------------------- |
| `pnpm dev`                                             | 启动本地开发服务器（端口 3000）                                         |
| `pnpm dev:domain`                                      | 监听 0.0.0.0，配合 Caddy 本地域名 HTTPS 开发                            |
| `pnpm build`                                           | `prisma generate && vite build`，同时生成路由树                         |
| `pnpm preview`                                         | 预览生产构建                                                            |
| `pnpm exec tsc --noEmit`                               | TypeScript 类型检查                                                     |
| `pnpm check` / `pnpm lint` / `pnpm format`             | Biome 检查 / lint / 格式化                                              |
| `pnpm format:md` / `pnpm lint:md`                      | Prettier 格式化 / 检查 Markdown 与 MDX                                  |
| `pnpm spell`                                           | cspell 检查文档与代码拼写                                               |
| `pnpm db:push`                                         | 同步 Prisma schema 到 PostgreSQL                                        |
| `pnpm db:generate`                                     | 生成 Prisma Client                                                      |
| `pnpm db:backfill`                                     | 历史数据幂等回填（用户关联、作者/协作者、searchText、Mongo visibility） |
| `pnpm blog:publish <file.md> [--draft]`                | 通过服务端发布流程导入 Markdown                                         |
| `pnpm assets:upload-imagekit [-- --material-icons]`    | 上传 `public/` 素材到 ImageKit                                          |
| `pnpm generate-covers` / `generate-bg` / `generate-og` | 本地生成博客封面 / 背景 / OG 图                                         |
| `pnpm sync-icons`                                      | 同步 Material Icons                                                     |

---

## 🗺️ 路由速览

| 路径                                                                             | 说明                                                                                |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `/`                                                                              | 首页                                                                                |
| `/blog`                                                                          | 博客列表 + 全文 / 标签 / 协作者搜索筛选 + 热词                                      |
| `/blog/$slug`                                                                    | 文章详情（公开文章未登录仅预览；私有文章仅站长 / 作者可见）                         |
| `/blog/new`、`/blog/edit/$slug`                                                  | 写作 / 编辑（站长与有权限作者）                                                     |
| `/settings/manage`                                                               | 站长站点管理（文章 / 分享链接 / 个人资料 / 作品集 Tabs，含待审核筛选、通过 / 驳回） |
| `/settings/about`                                                                | 站长关于页内容编辑（双语简介、研发兴趣、技术能力分组、精选项目、FAQ，支持恢复默认） |
| `/blog/review`                                                                   | 兼容跳转 → `/settings/manage?status=pending_review`                                 |
| `/account/posts`                                                                 | 个人文章管理（编辑 / 提交审核 / 公开私有切换 / 删除）                               |
| `/account/mcp/tokens`                                                            | MCP 令牌申请与管理                                                                  |
| `/account/mcp/permissions`                                                       | 权限申请、审批与用户权限管理                                                        |
| `/share/$token`                                                                  | 文章限时分享页（按访客去重计次）                                                    |
| `/projects/github`、`/projects/material-icons`、`/projects/mcp`                  | 作品集与 MCP Market（含 `/projects/mcp/blog` Blog MCP 套件）                        |
| `/experience`、`/about`                                                          | 经历时间线与关于页                                                                  |
| `/api/blog`                                                                      | Blog MCP 远程端点                                                                   |
| `/api/github`、`/api/database`、`/api/mq`、`/api/vector`、`/api/register-config` | 其它 MCP 端点                                                                       |
| `/api/auth/github`、`/api/auth/logout`                                           | GitHub OAuth 登录 / 登出                                                            |
| `/sitemap.xml`、`/robots.txt`、`/llms.txt`                                       | SEO / GEO 输出                                                                      |

---

## 📝 博客精选

站点持续记录工程实践、架构复盘与 STAR / SOP 长文，例如：

- [从 Scripts 到 MCP：把博客脚本与 Workflow 全面迁移成带权限和幂等的远程 MCP](https://dam.luhanxin.com/blog/scripts-to-mcp-blog-tool-migration-sop-star)
- [DAM 下一阶段迭代任务清单与架构设计：用户、协作者、通知、审核、搜索、公私文章与历史兼容](https://dam.luhanxin.com/blog/dam-next-iteration-task-plan-star)
- [博客搜索从整页刷新到局部检索：相关度排序、搜索热词与 STAR 复盘 SOP](https://dam.luhanxin.com/blog/blog-search-local-refresh-relevance-hot-words-star)
- [DAM 哪些功能应该上 MQ：从同步邮件到可靠事件队列的架构分析、选型对比与 STAR SOP](https://dam.luhanxin.com/blog/dam-mq-architecture-analysis-star-sop)
- [文章分享次数瞬间归零？分享令牌计数 Bug 修复、MCP 写作提示词与分享链接工具实践](https://dam.luhanxin.com/blog/blog-share-token-usage-dedupe-mcp-star-sop)
- [本地开发也能用 https://dam.luhanxin.com：Docker Caddy + hosts + Vite 的 STAR 复盘与 SOP](https://dam.luhanxin.com/blog/local-https-domain-dev-docker-caddy-star)

> 博客写作规范已固化为 Blog MCP 工具 `get_writing_prompt`，不绑定具体项目（可传 `project` 背景），Agent 写文章前可先调用获取 frontmatter、STAR 结构、Context 四问、全流程总结与最终叙述逻辑、多方案对比、真实代码与发布流程要求。

---

## 📚 文档导航

- 产品范围：[`docs/product/prd.md`](docs/product/prd.md)
- 分阶段路线图：[`docs/product/roadmap.md`](docs/product/roadmap.md)
- 架构概览：[`docs/architecture/overview.md`](docs/architecture/overview.md)
- 博客存储迁移设计：[`docs/architecture/blog-storage-migration.md`](docs/architecture/blog-storage-migration.md)
- 架构决策记录：[`docs/adr/`](docs/adr/)
  - [`ep-1-use-file-router.md`](docs/adr/ep-1-use-file-router.md)
  - [`ep-2-seo-geo-route-states.md`](docs/adr/ep-2-seo-geo-route-states.md)
- 开发指南：[`docs/guides/development.md`](docs/guides/development.md)
- 内容发布流程：[`docs/guides/content-workflow.md`](docs/guides/content-workflow.md)
- SEO / GEO 与路由体验 SOP：[`docs/guides/seo-geo.md`](docs/guides/seo-geo.md)
- 国际化指南：[`docs/guides/i18n.md`](docs/guides/i18n.md)
- 国际化踩坑复盘（STAR）：[`docs/guides/i18n-locale-switch-case-study.md`](docs/guides/i18n-locale-switch-case-study.md)
- 滚动恢复复盘（STAR + SOP）：[`docs/guides/tanstack-router-scroll-restoration-case-study.md`](docs/guides/tanstack-router-scroll-restoration-case-study.md)
- Vercel Integrations 接入：[`docs/guides/vercel-integrations.md`](docs/guides/vercel-integrations.md)
- ImageKit 上传选型与学习：[`docs/guides/imagekit-upload.md`](docs/guides/imagekit-upload.md)
- ImageKit 目录与操作：[`docs/guides/imagekit-operations.md`](docs/guides/imagekit-operations.md)
- 自定义域名实操：[`docs/guides/custom-domain.md`](docs/guides/custom-domain.md)
- 视觉素材与 OG 图：[`docs/guides/visual-assets.md`](docs/guides/visual-assets.md)

---

## ☁️ 部署（Vercel）

1. 将仓库连接到 Vercel，Framework Preset 自动识别 TanStack Start / Nitro；
2. 在 Project → Settings → Environment Variables 配置 `.env.example` 中的服务端变量（Production / Preview 按需）；
3. 数据库 schema 变更时在本地执行 `pnpm db:push`，数据回填执行 `pnpm db:backfill`，站点文案初始化执行 `pnpm db:seed-site`；
4. 部署后验证 `/blog`、`/projects/mcp`、`/api/blog` 与 `sitemap.xml` / `robots.txt` / `llms.txt`；
5. 通知邮件需要 `RESEND_API_KEY`、`NOTIFICATION_FROM_EMAIL`（Resend 已验证域名，如 `notifications@dam.luhanxin.com`）、`RESEND_NOTIFICATION_TEMPLATE_ID` 与 `OWNER_NOTIFICATION_EMAIL`；托管模板在 Resend 控制台创建并发布，详见 `docs/guides/resend-email.md`。

> 当前项目未引入 MQ / 常驻 Worker；邮件发送为 best-effort，失败会记录在通知表。关于邮件通知、发布副作用、热词与 GitHub 同步的异步化与 MQ 演进方案，可参考博客文章《DAM 哪些功能应该上 MQ》。

---

## 👤 作者

- 姓名：luhanxin
- GitHub：[@juwenzhang](https://github.com/juwenzhang)
- 站点：[dam.luhanxin.com](https://dam.luhanxin.com)
- 方向：前端基建 / 全栈 / AI

<p align="center">
  <sub>写代码，也养猫、看花、晒太阳。</sub>
</p>
