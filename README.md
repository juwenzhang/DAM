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
- 🔌 **REST API v1**：`/api/v1` 覆盖文章 / 审核 / 媒体 / 作品集 / 站点 / 通知 / 公告 / 用户管理，支持 Cookie 与 API Key（scope 授权），提供 OpenAPI 文档与 `/api-docs` 在线调试页
- 🛡️ **API 防护**：按 API Key / Cookie 会话 / 匿名 IP + User-Agent 分层限流，写操作与媒体上传按权重计费，Redis Lua 原子计数并支持内存降级
- 🧩 **MCP 能力**：项目内提供 `/api/blog` 远程 MCP 与 GitHub / Database / MQ / Vector / Register & Config 工具套件
- 🗂️ **作品集**：GitHub 仓库动态元数据、提交记录、代码浏览、README / 中文 README、Material Icons 图标库
- 💼 **经历时间线**：工作、实习、校园、项目、GitHub 经历统一展示与类型筛选
- 🛠️ **站内工具集**：知识库 RAG 问答与在线简历编辑器（结构化编辑、A4 实时预览、ATS 检查、PDF / JSON 导出）
- 🌍 **双语与 SEO/GEO**：Paraglide `zh-CN` / `en`、按地区与浏览器语言自动选择页面语言、SSR、canonical、Open Graph、JSON-LD、sitemap、robots、llms.txt

---

## 🧱 技术栈

| 领域             | 选型                                                                                  |
| ---------------- | ------------------------------------------------------------------------------------- |
| 框架             | TanStack Start + TanStack Router（file-router）+ TanStack Query                       |
| 服务端           | TanStack Start Server Functions + 服务端路由 + REST API v1                            |
| UI               | React 19 + Tailwind CSS v4 + Shadcn/Radix + Lucide Icons                              |
| 编译器           | React Compiler                                                                        |
| 代码质量         | Biome（lint / format）+ TypeScript                                                    |
| 数据库（事实源） | PostgreSQL（Prisma 7）                                                                |
| 读模型           | MongoDB Atlas（`post_documents` 渲染后的 HTML / TOC / 原文）                          |
| 缓存             | Redis（Upstash / ioredis）：版本化博客缓存、热词缓存、通知未读缓存、API 限流桶        |
| 媒体存储         | ImageKit（图片 / 封面 / Markdown 原始文件 / CDN 变换）                                |
| 搜索             | PostgreSQL `searchText` + 相关度加权排序 + 搜索热词（PG + Redis）                     |
| 通知             | 站内通知表 + Header 铃铛轮询 + Resend 邮件（可降级）+ Outbox 补偿                     |
| 鉴权             | GitHub OAuth（自建签名会话 Cookie）+ 站内 MCP 限时令牌 + API Key                      |
| MCP              | `@modelcontextprotocol/sdk`（Streamable HTTP / JSON-RPC）                             |
| 国际化           | Paraglide JS（`zh-CN` 默认 + `en`）                                                   |
| 部署             | Vercel（Web / API）+ GitHub Actions（Outbox 补偿）；可选 Railway 常驻 Collab / Worker |

---

## 🏗️ 架构总览

```text
浏览器 / API 客户端 / MCP 客户端
   │
   ├─ 页面 SSR / CSR（TanStack Start + TanStack Router + Paraglide）
   ├─ Server Functions（createServerFn）—— 默认数据访问层
   ├─ REST API v1（/api/v1）—— Cookie / API Key + scope + 分层限流
   │    ├─ /api-docs             Swagger UI 文档页（明暗主题自适应）
   │    └─ /api/v1/openapi.json  OpenAPI 3.1 规范
   ├─ 远程 MCP 端点：
   │    ├─ /api/blog            站内用户令牌 + 工具级权限 + 幂等写操作
   │    ├─ /api/github          GitHub 仓库 / 提交 / README / 代码查询
   │    ├─ /api/database        PostgreSQL / MySQL / SQL Server / MongoDB / Redis 等只读探索
   │    ├─ /api/mq              Kafka / RabbitMQ / Pulsar / MQTT 只读探索
   │    ├─ /api/vector          Qdrant / Milvus / Weaviate / ChromaDB / Neo4j 只读探索
   │    └─ /api/register-config etcd / ZooKeeper / Nacos / Consul 只读探索
   │
   ▼
PostgreSQL（事实源）── Redis（派生缓存 / 限流桶）── MongoDB（读模型）── ImageKit（媒体与公开 Markdown）
```

### 数据职责边界

| 存储           | 负责内容                                                                                                       | 关键设计                                                                |
| -------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **PostgreSQL** | 文章元数据、翻译、标签、版本、用户、协作者、通知、权限申请、MCP 令牌、API Key、Outbox 事件、幂等记录、搜索热词 | 唯一事实源；Prisma 事务；唯一约束兜底幂等                               |
| **Redis**      | 博客列表 / 详情缓存、`blog:version`、搜索热词缓存、通知未读数、API 限流桶                                      | `blog:version` + `BLOG_CACHE_SCHEMA` 版本化失效；限流失败自动回源内存桶 |
| **MongoDB**    | `post_documents`：渲染后的 HTML、TOC、`sourceMarkdown`、meta                                                   | 读模型，不可用时回源 ImageKit / PG                                      |
| **ImageKit**   | 图片、封面、公开文章的 `.md` 原始文件、CDN 变换                                                                | 私有文章不上传公开 CDN；`dam-*` 目录约定                                |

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
- 通知 Outbox：`createNotification` 在同一事务写入通知与 `outbox_events`，创建后尽力即时触发，失败按指数退避重试；进入 `FAILED` 的邮件事件由 worker / cron 按冷却期与恢复上限自动重新入队补发（默认 10 分钟冷却、最多 3 轮、最长 24 小时，永久失败不自动补发）；支持 `pnpm outbox:process` 与受 `CRON_SECRET` 保护的 `/api/internal/outbox` 补偿端点
- 定时补偿：由 `.github/workflows/outbox-cron.yml` 每 5 分钟调用一次 `/api/internal/outbox`（GitHub Actions 调度可能略有延迟，但远快于 Hobby 每日一次）；仓库需配置 Actions secret `CRON_SECRET`，可选变量 `SITE_URL`（默认 `https://dam.luhanxin.com`）；Railway Worker 常驻轮询并周期性补发失败邮件 / 对账卡死公告
- 邮件模板复用：站内事件共用 `dam-notification` 模板，由 `TYPE_META` 切换文案、徽章与配色，不按事件维护多份 Resend HTML；公告 / 上线通知使用独立模板 `dam-announcement`（`RESEND_ANNOUNCEMENT_TEMPLATE_ID`），正文由服务端 Markdown 渲染并 sanitize 后传入
- 通知消息 / 上线公告：站长在 `/settings/manage?tab=announcements` 编辑站点公告、维护通知与上线通知，支持站内通知 + 邮件双通道、定时发送、测试发送、实时预览与收件人投递明细；也可通过 `/api/v1/announcements`（`announcements:read` / `announcements:write` / `announcements:send`）与 Announcements MCP 管理；`main` 分支 CI 通过后由 `.github/workflows/release-announcement.yml` 自动汇总提交并发送上线通知（站内通知 + 邮件，可通过仓库变量 `RELEASE_ANNOUNCEMENT_AUTO_SEND=false` 改为仅生成草稿审核），字段预留 `aiSummary` 供后续 GitHub AI 代码审查摘要接入
- 触发事件：首次 GitHub 登录注册、文章提交审核 / 审核通过 / 驳回、MCP 权限申请 / 审批结果、站长修改用户站点角色、站长直接调整 MCP 权限或启停访问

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

### 4. REST API v1、OpenAPI 与防爆刷

- **统一入口**：`/api/v1` 提供 REST API，响应统一 `{ data }` / `{ error }` 信封并带 `X-API-Version: v1`；支持 Cookie 登录态与 API Key（`Authorization: Bearer dam_key_...` 或 `X-API-Key`）
- **能力范围**：文章读写 / 审核 / 草稿与私有正文、媒体上传、作品集 CRUD、站点资料更新、通知已读、公告草稿 / 发送 / 收件人、用户管理
- **API Key**：在 `/account/api-keys` 创建与管理，按 scope 授权（文章、审核、媒体、作品集、站点、通知、公告、用户管理等 26 个 scope），数据库只保存 SHA-256 哈希与前缀；有效 Key 可在站点内编辑名称与权限（不改变 Token），也可通过 `PATCH /api/v1/api-keys/$id` 修改，新增权限不能超过操作者自身可授予范围（API Key 自身操作时不能自我提权）
- **OpenAPI / Swagger**：`/api-docs` 页面随站点明暗主题自适应渲染 Swagger UI，并提供「获取 API Key」入口；原始规范位于 `/api/v1/openapi.json`（OpenAPI 3.1，含 429 公共错误响应）
- **分层限流**：
  - 全局 IP + User-Agent 桶 300 次/分钟兜底；
  - API Key 120 次/分钟、Cookie 会话 120 次/分钟、匿名请求 40 次/分钟；
  - 读操作权重 1、普通写操作权重 3、`POST /api/v1/media` 权重 10；
  - Redis Lua 原子执行检查 / 递增 / 过期设置，Redis 不可用时降级为内存桶；
  - 超限返回 `429 rate_limited`，附带 `Retry-After`、`X-RateLimit-Limit`、`X-RateLimit-Remaining`、`X-RateLimit-Reset`

### 5. MCP Market 与其它套件

站点 `/about/projects/mcp` 提供 9 套远程 MCP Playground：

- **Blog MCP**（`/about/projects/mcp/blog`）：站内文章写作与内容管理（搜索/热词、写作提示词、封面生成、创建/更新/发布/审核、媒体上传、分享链接，使用站内限时令牌鉴权）
- **Annual MCP**（`/about/projects/mcp/annual`）：年度总结发布与板块化写入（草稿、发布与删除）
- **Resume MCP**（`/about/projects/mcp/resume`）：简历草稿读写（`/api/resume`，`resume:read` / `resume:write` / `resume:export`）、校招 / 社招写作 SOP 与每块案例、ATS 检查与 ATS 文本 / Markdown / JSON / 可打印 HTML 导出；与 `/tools/resume` 登录同步草稿
- **Announcements MCP**（`/about/projects/mcp/announcements`）：站点公告与上线通知管理（`/api/announcements`，`announcements:read` / `announcements:write` / `announcements:send`），支持草稿增删改查、预览渲染与预计收件人、立即 / 定时发送、取消定时与收件人投递明细
- GitHub MCP（客户端自带 Token，仓库 / 提交 / diff / README / 代码 / 语言统计）
- Database MCP（PostgreSQL / MySQL / MariaDB / SQL Server / MongoDB / Redis / Elasticsearch / ClickHouse 只读）
- MQ MCP（Kafka / RabbitMQ / Pulsar / MQTT 只读）
- Vector MCP（Qdrant / Milvus / Weaviate / ChromaDB / Neo4j 只读）
- Register & Config MCP（etcd / ZooKeeper / Nacos / Consul 只读）

远程套件均支持标准 MCP Streamable HTTP，连接信息随 `arguments.connection` 动态传入，并做 SSRF 防护与只读守卫。

### 6. 作品集与经历

- **作品集**：`/about/projects/github` 仓库动态元数据（清单来自 PostgreSQL，可在 `/settings/manage?tab=projects` 在线增删改 / 排序 / 显隐；封面支持本地上传自动裁切 1200×630 WebP 入 ImageKit，也支持针对作品集风格的 AI 提示词 + 封面预览生成后上传；封面会展示在 `/about/projects/github` 列表与项目详情、`/about` 精选项目与 `/about/experience` 项目经历卡片，无封面时沿用原卡片样式，替换封面会清理旧托管文件）、语言占比、活跃度图表、提交记录、代码浏览、README / 中文 README
- **Material Icons**：`/about/projects/material-icons` 图标库
- **工作与实习经历**：`/about/experience` 合并页，支持类型筛选；旧 `/work`、`/internship`、`/experience` 307 重定向
- **关于页**：`/about` 个人信息、技术栈、FAQ、Person JSON-LD（个人资料来自 PostgreSQL，可在 `/settings/manage?tab=profile` 编辑；关于页双语简介、研发兴趣、技术能力分组、精选项目、自定义 FAQ 可在 `/settings/about` 在线编辑）

### 7. 站内工具集与自动语言

- **工具集入口**：`/tools` 汇总站内工具，采用全屏工作台模式（不套全站 Header / Footer），中英文双语。
- **在线简历编辑器**（`/tools/resume`）：侧边栏切换编辑每一块（基本信息 / 简介 / 工作 / 实习 / 项目 / 教育 / 技能，章节可排序）、Markdown 分块与全篇源码编辑及 `/` 指令（`/bullet`、`/star`、`/impact`、`/summary`、`/intern`、`/project`、`/skill`、`/example`）、校招 / 社招写作 SOP 与每块填写案例、紧凑字号与 4 套模板 A4 实时预览、撤销/重做、`localStorage` 自动保存、登录后与 `ResumeDraft` 服务端草稿同步并支持 Resume MCP 读写、JSON / Markdown 导入导出、8 项 ATS 兼容性检查与规范化纯文本导出、打印导出 A4 PDF；支持一键载入站点已有资料作为起点。领域模型、ATS、Markdown 与 SOP 规则在 `@dam/domain/resume`；页面需 GitHub 登录后使用（草稿按账号隔离，`localStorage` 仅作本机兜底备份）。
- **知识库 RAG**（`/tools/rag`）：登录用户可检索平台公开内容并上传个人文档，带引用回答（需登录，不对外开放索引）。
- **按地区自动选择语言**：首次访问无语言前缀的页面时，`src/server.ts` 按「手动偏好 cookie > CDN 地区头（`x-vercel-ip-country` / `cf-ipcountry` 等）> `Accept-Language`」判定并 307 重定向到对应语言版本；手动切换写入 `dam-locale` cookie 记住选择；爬虫与非文档请求不受影响。详见 [`docs/guides/i18n.md`](docs/guides/i18n.md)。

---

## 📁 目录结构

```text
packages/                    pnpm workspace 包（源码直出，exports 指向 src/*.ts）
├─ contracts/                @dam/contracts 纯契约（类型 / zod / 共享常量，含 session 常量）
├─ domain/                   @dam/domain 纯领域规则与 ImageKit 路径约定（含简历模型与 ATS 校验）
├─ server-kit/               @dam/server-kit 通用服务端运行时（Prisma / MongoDB / Redis / HTTP / MCP / Outbox / Mail）
│  └─ src/generated/prisma/  Prisma Client 生成产物（不手改，已 gitignore）
├─ media/                    @dam/media ImageKit 适配、封面生成与媒体上传
├─ notifications/            @dam/notifications 通知邮件 Outbox 消费与模板变量
├─ worker/                   @dam/worker Outbox 轮询常驻 worker（tsdown 独立产物）
└─ collab/                   @dam/collab Hocuspocus 协作服务入口、令牌与文档服务（tsdown 独立产物）

src/                         TanStack Start 应用层
├─ routes/                    TanStack Router 文件路由
│  ├─ blog/                   博客列表 / 详情 / 写作 / 编辑 / 审核跳转
│  ├─ account/
│  │  ├─ posts.tsx            我的文章管理
│  │  ├─ api-keys.tsx         个人 API Key 管理
│  │  └─ mcp/                 MCP 令牌与权限申请（tabs 子路由）
│  ├─ projects/               作品集 / GitHub / Material Icons / MCP Market
│  ├─ tools/                  站内工具集（/tools、/tools/rag、/tools/resume）
│  ├─ settings/               站长站点管理 / 关于页内容编辑
│  ├─ share/$token.tsx        文章限时分享页
│  ├─ api-docs.tsx            Swagger UI 文档页（适配站点明暗主题）
│  ├─ api/v1/                 REST API v1（文章 / 审核 / 媒体 / 作品集 / 站点 / 通知 / 用户 / OpenAPI）
│  ├─ api/(mcp)/              远程 MCP 端点（blog / github / database / mq / vector / register-config）
│  ├─ api/internal/outbox.ts  Outbox Cron 补偿端点（CRON_SECRET 保护）
│  ├─ api/auth/               GitHub OAuth 回调 / 登出
│  ├─ sitemap.xml / robots / llms.txt
│  └─ __root.tsx / about / experience / sign-in
├─ modules/                   业务域应用层（application / infrastructure / web / servers / seed）
│  ├─ auth/                   认证 Actor、API Key、会话、OAuth
│  ├─ blog/                   文章发布、读取、搜索、分享、审核、MCP 工具与权限（editor-extensions 保留在此）
│  ├─ mcp/                    MCP 平台入口、工具协议与远程套件
│  ├─ notifications/          站内通知应用服务（邮件 Outbox 在 @dam/notifications）
│  ├─ projects/               作品集数据与站长管理
│  ├─ site/                   个人资料 / 关于页 / 站点内容
│  ├─ users/                  统一站点用户与角色管理
│  ├─ experience/             经历模型、seed 与展示
│  ├─ photos/                 照片墙与照片集
│  ├─ resume/                 在线简历编辑器（侧边栏分块 / Markdown 指令 / SOP / A4 预览 / ATS / 服务端草稿 / zod 解析 / 站点资料 seed）
│  ├─ collab/                 协作应用入口（服务实现与令牌在 @dam/collab）
│  ├─ github/                 GitHub 统计、作品集与贡献图
│  └─ 契约（contracts/）与纯领域（domain/）已分别迁至 packages/contracts、packages/domain
├─ components/                layout / ui / auth / decor
├─ lib/                       seo / date / locale / locale-auto / utils 等通用工具
├─ data/                      material icons 静态映射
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

# 4. 初始化站点内容（幂等，可重复执行）
pnpm db:seed-site

# 5. 启动开发服务器
pnpm dev
```

访问 `http://localhost:3000`。

### 工作流与提交规范

- 首次克隆后执行 `pnpm prepare` 安装 Husky 钩子：`pre-commit` 运行 `lint-staged`，`commit-msg` 运行 `commitlint`。
- 提交信息遵循 Conventional Commits，例如 `feat: ...`、`fix: ...`、`docs: ...`、`refactor: ...`、`chore: ...`。
- 代码 / JSON / CSS 使用 Biome；Markdown / MDX 使用 Prettier；中英文混排文档使用 cspell 检查拼写。
- 配置文件：`biome.json`、`.prettierrc.json`、`cspell.json`、`commitlint.config.mjs`、`lint-staged.config.mjs`、`.editorconfig`、`.npmrc`、`.nrmrc`。

### 本地一键开发与 HTTPS（Docker Compose）

根目录 `docker-compose.yml` 可一键启动 PostgreSQL、Redis、Web、Hocuspocus Collab、Outbox Worker 与 Caddy，本地使用 `https://dam.luhanxin.com` 与 `wss://dam.luhanxin.com/collab`：

```bash
pnpm local:up    # 首次构建并启动整套本地栈
pnpm local:ca    # 信任 Caddy 内部 CA（首次一次）
pnpm local:down  # 停止
```

也支持宿主机热更新（`pnpm dev:domain` + `docker compose up -d postgres redis caddy`）与 Vite 直连 mkcert HTTPS（`.env.local` 设置 `VITE_DEV_HTTPS=true` 后 `pnpm dev:https`）。详见 `docs/guides/local-docker.md` 与 `deploy/caddy/Caddyfile`。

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
| 站点         | `VITE_SITE_URL`（公开站点地址，不是密钥；生产 `https://dam.luhanxin.com`，`test` 分支 `https://test.dam.luhanxin.com`）                       |
| 通知邮件     | `RESEND_API_KEY`、`NOTIFICATION_FROM_EMAIL`、`RESEND_NOTIFICATION_TEMPLATE_ID`、`RESEND_ANNOUNCEMENT_TEMPLATE_ID`、`OWNER_NOTIFICATION_EMAIL` |
| 定时任务     | `CRON_SECRET`（保护 `/api/internal/outbox` 补偿端点；Vercel 环境变量与 GitHub Actions secret 保持同一值）                                     |

> 密钥只放服务端环境变量，前端不可见；除 `VITE_SITE_URL` / 公开 Supabase 变量外，禁止使用 `VITE_` 前缀。

---

## 🛠️ 常用命令

| 命令                                        | 说明                                                            |
| ------------------------------------------- | --------------------------------------------------------------- |
| `pnpm dev`                                  | 启动本地开发服务器（端口 3000）                                 |
| `pnpm dev:domain`                           | 监听 0.0.0.0，配合 Caddy 本地域名 HTTPS 开发                    |
| `pnpm dev:https`                            | Vite + mkcert 直连 HTTPS（需 `VITE_DEV_HTTPS=true`）            |
| `pnpm local:up` / `local:down` / `local:ca` | 本地 docker compose 一键启动 / 停止 / 信任 Caddy 根证书         |
| `pnpm build`                                | `prisma generate && build:services && vite build`               |
| `pnpm build:services`                       | tsdown 打包 `@dam/worker` 与 `@dam/collab`                      |
| `pnpm preview`                              | 预览生产构建                                                    |
| `pnpm exec tsc --noEmit`                    | TypeScript 类型检查                                             |
| `pnpm check`                                | Biome 检查 + 架构分层检查（`pnpm check:arch` 可单独执行）       |
| `pnpm format:md` / `pnpm lint:md`           | Prettier 格式化 / 检查 Markdown 与 MDX                          |
| `pnpm spell`                                | cspell 检查文档与代码拼写                                       |
| `pnpm db:push`                              | 同步 Prisma schema 到 PostgreSQL                                |
| `pnpm db:generate`                          | 生成 Prisma Client                                              |
| `pnpm db:seed-site`                         | 幂等初始化站点个人资料 / 关于页 / 作品集内容                    |
| `pnpm outbox:process`                       | 本地 / 脚本执行 Outbox 补偿 worker                              |
| `pnpm outbox:worker`                        | 构建并运行 `@dam/worker`（Railway / 本地 Outbox 常驻轮询）      |
| `pnpm collab:server`                        | 构建并运行 `@dam/collab`（Hocuspocus / Yjs WebSocket 协作服务） |
| `pnpm blog:publish <file.md> [--draft]`     | 通过服务端发布流程导入 Markdown                                 |

---

## 🗺️ 路由速览

| 路径                                                                              | 说明                                                                                                             |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `/`                                                                               | 首页                                                                                                             |
| `/blog`                                                                           | 博客列表 + 全文 / 标签 / 协作者搜索筛选 + 热词                                                                   |
| `/blog/$slug`                                                                     | 文章详情（公开文章未登录仅预览；私有文章仅站长 / 作者可见）                                                      |
| `/blog/new`、`/blog/edit/$slug`                                                   | 写作 / 编辑（站长与有权限作者）                                                                                  |
| `/settings/manage`                                                                | 站长站点管理（文章 / 分享链接 / 个人资料 / 作品集 / 经历 / 用户管理 / 通知消息 Tabs，含待审核筛选、通过 / 驳回） |
| `/settings/about`                                                                 | 站长关于页内容编辑（双语简介、研发兴趣、技术能力分组、精选项目、FAQ，支持恢复默认）                              |
| `/blog/review`                                                                    | 兼容跳转 → `/settings/manage?status=pending_review`                                                              |
| `/account/posts`                                                                  | 个人文章管理（编辑 / 提交审核 / 公开私有切换 / 删除）                                                            |
| `/account/api-keys`                                                               | 个人 API Key 创建、名称 / scope 编辑与撤销                                                                       |
| `/account/mcp/tokens`                                                             | MCP 令牌申请与管理                                                                                               |
| `/account/mcp/permissions`                                                        | 权限申请、审批与用户权限管理                                                                                     |
| `/api-docs`                                                                       | API 文档页面（Swagger UI + 获取 API Key 入口，适配明暗主题）                                                     |
| `/api/v1/openapi.json`                                                            | OpenAPI 3.1 规范 JSON                                                                                            |
| `/api/v1/*`                                                                       | REST API v1（Cookie / API Key + scope + 分层限流）                                                               |
| `/api/internal/outbox`                                                            | Outbox Cron 补偿端点（`CRON_SECRET` 保护）                                                                       |
| `/share/$token`                                                                   | 文章限时分享页（按访客去重计次）                                                                                 |
| `/about/projects/github`、`/about/projects/material-icons`、`/about/projects/mcp` | 作品集与 MCP Market（含 `/about/projects/mcp/blog` Blog MCP 套件；旧 `/projects/*` 307 重定向）                  |
| `/about/experience`、`/about`                                                     | 经历时间线与关于页（旧 `/experience` 307 重定向）                                                                |
| `/tools`                                                                          | 站内工具集入口（开放索引）                                                                                       |
| `/tools/resume`                                                                   | 在线简历编辑器（侧边栏分块 / Markdown 指令 / 校招社招 SOP / ATS / PDF / JSON / MD，需登录，noIndex）             |
| `/tools/rag`                                                                      | 知识库 RAG 问答（需登录，noIndex）                                                                               |
| `/api/blog`、`/api/annual`、`/api/resume`、`/api/announcements`                   | 站内 Blog / Annual / Resume / Announcements MCP 远程端点                                                         |
| `/api/github`、`/api/database`、`/api/mq`、`/api/vector`、`/api/register-config`  | 其它 MCP 端点                                                                                                    |
| `/api/auth/github`、`/api/auth/logout`                                            | GitHub OAuth 登录 / 登出                                                                                         |
| `/sitemap.xml`、`/robots.txt`、`/llms.txt`                                        | SEO / GEO 输出                                                                                                   |

---

## 📝 博客精选

站点持续记录工程实践、架构复盘与 STAR / SOP 长文，例如：

- [从 Scripts 到 MCP：把博客脚本与 Workflow 全面迁移成带权限和幂等的远程 MCP](https://dam.luhanxin.com/blog/scripts-to-mcp-blog-tool-migration-sop-star)
- [DAM 下一阶段迭代任务清单与架构设计：用户、协作者、通知、审核、搜索、公私文章与历史兼容](https://dam.luhanxin.com/blog/dam-next-iteration-task-plan-star)
- [博客搜索从整页刷新到局部检索：相关度排序、搜索热词与 STAR 复盘 SOP](https://dam.luhanxin.com/blog/blog-search-local-refresh-relevance-hot-words-star)
- [DAM 哪些功能应该上 MQ：从同步邮件到可靠事件队列的架构分析、选型对比与 STAR SOP](https://dam.luhanxin.com/blog/dam-mq-architecture-analysis-star-sop)
- [文章分享次数瞬间归零？分享令牌计数 Bug 修复、MCP 写作提示词与分享链接工具实践](https://dam.luhanxin.com/blog/blog-share-token-usage-dedupe-mcp-star-sop)
- [如何防止 API 被爆刷：从分层限流到 Redis Lua 的工程实践](https://dam.luhanxin.com/blog/api-rate-limiting-in-practice)
- [本地开发也能用 https://dam.luhanxin.com：Docker Caddy + hosts + Vite 的 STAR 复盘与 SOP](https://dam.luhanxin.com/blog/local-https-domain-dev-docker-caddy-star)

> 博客写作规范已固化为 Blog MCP 工具 `get_writing_prompt`，不绑定具体项目（可传 `project` 背景与 `style` 风格）。`style=blog` 面向读者友好博客（问题叙事、人话解释、只做方案对比与结论、少表格、精选代码）；`style=deep`（默认）保留 STAR 结构、Context 四问、多方案对比、原理与结论、全流程总结，适合深度复盘与面试讲述。两者都不写行动建议、下一步或检查清单。

---

## 📚 文档导航

- 产品范围：[`docs/product/prd.md`](docs/product/prd.md)
- 分阶段路线图：[`docs/product/roadmap.md`](docs/product/roadmap.md)
- 架构概览：[`docs/architecture/overview.md`](docs/architecture/overview.md)
- Workspace 包与分层：[`docs/architecture/workspace-packages.md`](docs/architecture/workspace-packages.md)
  - [`@dam/contracts`](packages/contracts/README.md) · [`@dam/domain`](packages/domain/README.md) · [`@dam/server-kit`](packages/server-kit/README.md) · [`@dam/media`](packages/media/README.md) · [`@dam/notifications`](packages/notifications/README.md) · [`@dam/worker`](packages/worker/README.md) · [`@dam/collab`](packages/collab/README.md)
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
- PWA（可安装 Web App）：[`docs/guides/pwa.md`](docs/guides/pwa.md)
- 知识库 RAG（工具集）：[`docs/guides/rag.md`](docs/guides/rag.md)

---

## 🌿 分支与发布流程（test → main）

- `main`：生产分支，部署 `https://dam.luhanxin.com`；CI 通过后自动发送上线通知。
- `test`：测试集成分支，部署 `https://test.dam.luhanxin.com`，用于上线前的功能与集成验证。
- 流程：其他开发分支（`feat/*`、`fix/*` 等）完成后先合入 `test` 分支，在测试域名验证通过后再合入 `main` 发布生产。
- 测试域名与分支级环境变量配置见 [`docs/guides/development.md`](docs/guides/development.md)「测试环境域名（test.dam.luhanxin.com）」。

---

## ☁️ 部署（Vercel）

1. 将仓库连接到 Vercel，Framework Preset 自动识别 TanStack Start / Nitro；
2. 在 Project → Settings → Environment Variables 配置 `.env.example` 中的服务端变量（按 Production / `test` 分支 / Preview 作用域设置，`VITE_SITE_URL` 按分支分别填生产或测试域名），包括 `REDIS_URL`、`CRON_SECRET` 等；
3. 数据库 schema 变更时在本地执行 `pnpm db:push`，站点文案初始化执行 `pnpm db:seed-site`；
4. 部署后验证 `/blog`、`/api-docs`、`/api/v1/openapi.json`、`/projects/mcp`、`/api/blog` 与 `sitemap.xml` / `robots.txt` / `llms.txt`；
5. 通知邮件需要 `RESEND_API_KEY`、`NOTIFICATION_FROM_EMAIL`（Resend 已验证域名，如 `notifications@dam.luhanxin.com`）、`RESEND_NOTIFICATION_TEMPLATE_ID`、`RESEND_ANNOUNCEMENT_TEMPLATE_ID`（公告模板，默认 `dam-announcement`）与 `OWNER_NOTIFICATION_EMAIL`；托管模板在 Resend 控制台或通过 Templates API 创建并发布，详见 `docs/guides/resend-email.md`；
6. Outbox 补偿由 GitHub Actions（`.github/workflows/outbox-cron.yml`）每 5 分钟调用 `/api/internal/outbox`：在仓库 Settings → Secrets and variables → Actions 配置 secret `CRON_SECRET`（与 Vercel 环境变量一致），可选配置变量 `SITE_URL`（默认 `https://dam.luhanxin.com`）；工作流仅在默认分支 `main` 上按计划运行，合并后生效，也可在 Actions 页面手动 `workflow_dispatch`。
7. `main` 分支上线通知由 `.github/workflows/release-announcement.yml` 在 CI 通过后调用 `POST /api/v1/announcements` 自动发送（站内通知 + 邮件，`mode: "publish"`）：在 `/account/mcp/api-keys` 为站长创建包含 `announcements:read`、`announcements:write`、`announcements:send` 的 API Key 并配置为 Actions secret `DAM_ANNOUNCEMENT_API_KEY`；默认自动发送，如需先审后发可在仓库 Variables 配置 `RELEASE_ANNOUNCEMENT_AUTO_SEND=false` 改为仅生成草稿，之后在 `/settings/manage?tab=announcements` 审核发送（可同时配置 `SITE_URL`）。

> 当前项目未引入 MQ；已提供 pnpm workspace 独立服务（`packages/collab` Hocuspocus + `packages/worker` Outbox 轮询，tsdown 打包），部署与鉴权见 `docs/guides/railway-services.md`，本地一键栈见 `docs/guides/local-docker.md`。未部署 Railway 时仍由 GitHub Actions 每 5 分钟补偿 `/api/internal/outbox`。通知通过 Outbox 记录并在失败时退避重试，耗尽后自动冷却补发（可恢复失败）或标记永久失败；邮件发送为 best-effort，失败会记录在通知表与公告收件人明细，公告支持在站点管理面板手动重试失败收件人。

---

## 👤 作者

- 姓名：luhanxin
- GitHub：[@juwenzhang](https://github.com/juwenzhang)
- 站点：[dam.luhanxin.com](https://dam.luhanxin.com)
- 方向：前端基建 / 全栈 / AI

<p align="center">
  <sub>写代码，也养猫、看花、晒太阳。</sub>
</p>
