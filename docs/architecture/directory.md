# DAM 目录与业务分层规范

本文记录 `refactor/refactor-file-layout` 分支的目录重构基线与当前 workspace 包分层：应用层位于 `src/`，可复用契约、纯领域规则、服务端运行时与常驻服务位于 `packages/`，包依赖图与新增包流程详见 `docs/architecture/workspace-packages.md`。

> 本文描述目标结构与迁移顺序，不代表所有目录已迁移完成；各阶段状态见文末「迁移阶段」。

## 1. 重构目标

1. 目录能直接回答：这是哪个业务域、哪一层、哪个入口。
2. Web Server Function、REST API、MCP Tool 都是入口适配器，共用同一套 application service。
3. 业务规则集中在 `domain`，权限判断只写一次；`Actor` 是统一认证主体。
4. 平台基础设施（数据库、缓存、HTTP、MCP runtime、Outbox 等）统一放到 `packages/server-kit`（`@dam/server-kit`），应用层不再保留 `src/server/`。
5. 不改变现有 URL、MCP 端点、数据库事实源和缓存 key，迁移期间通过 re-export / redirect 保持兼容。

## 2. 目标目录

```text
packages/
├── contracts/                      @dam/contracts 纯契约（DTO / zod schema / 共享常量）
├── domain/                         @dam/domain 纯领域规则、类型与 ImageKit 路径约定
├── server-kit/                     @dam/server-kit 平台基础设施
│   ├── db/                         Prisma / MongoDB 连接与 postgres-url
│   ├── cache/                      Redis 缓存 / 限流
│   ├── http/                       响应、限流、OpenAPI
│   ├── mcp/                        MCP runtime、鉴权、幂等、限流
│   ├── outbox/                     站内事件 outbox
│   ├── mail/                       邮件 Provider 适配
│   ├── security/                   SSRF / 网络访问控制
│   └── src/generated/prisma/       Prisma 生成物（勿手改）
├── media/                          @dam/media ImageKit 适配、封面生成、媒体上传
├── notifications/                  @dam/notifications 通知邮件 Outbox 消费与模板
├── worker/                         @dam/worker Outbox 常驻 worker
└── collab/                         @dam/collab Hocuspocus 协作服务 / 令牌 / 文档服务

src/
├── routes/                         页面与 HTTP / MCP 入口，保持薄
│   ├── api/                        auth / v1 / (mcp) / internal
│   └── ...                         页面路由
├── modules/                        业务域应用层
│   ├── auth/ users/ blog/ site/ projects/ experience/ github/ photos/
│   ├── mcp/                        application / infrastructure / servers / web
│   ├── notifications/              站内通知应用服务
│   └── collab/                     协作应用入口（服务实现与令牌在 @dam/collab）
├── components/                     通用 UI
├── lib/                            通用工具（seo / date / locale / utils）
├── data/                           仅保留真正静态的数据
├── paraglide/                      Paraglide 生成物（勿手改）
└── server.ts / router.tsx          TanStack Start 自定义入口与路由实例
```

## 3. 模块内部分层

单个业务域在 `src/modules/<domain>/` 只保留应用层代码，按需创建子目录：

```text
modules/<domain>/
├── application/     # 用例编排、事务边界、缓存失效、权限调用
├── infrastructure/  # Repository、缓存、外部服务适配（保留在应用层的数据库 / 第三方适配）
├── web/             # Server Function、Hooks、组件
├── servers/         # MCP 套件入口（仅 mcp 模块）
└── seed/            # 默认 seed fallback（site / projects / experience）
```

纯领域与契约拆到独立包：

```text
packages/contracts/src/<domain>/  # DTO、zod schema、共享常量（@dam/contracts）→ 只依赖 @dam/domain 与 zod
packages/domain/src/<domain>/     # 实体类型、纯函数规则、路径约定（@dam/domain）→ 无外部依赖
```

### 分层职责

| 层 / 包           | 负责                                          | 不负责                          |
| ----------------- | --------------------------------------------- | ------------------------------- |
| `@dam/domain`     | 实体、值对象、状态机、权限 policy、纯函数规则 | Prisma / Redis / Cookie / React |
| `@dam/contracts`  | DTO、输入输出 schema、共享常量、协议元数据    | 服务端副作用 / 运行时 IO        |
| `@dam/server-kit` | 数据库 / Redis / HTTP / MCP / Outbox / Mail   | 业务规则、权限业务判断          |
| `application`     | 查询和命令用例、事务、缓存失效、事件写入      | 直接读 cookie/token、直接拼 UI  |
| `infrastructure`  | 本模块 PG / Redis / Mongo / 外部 API 适配     | 业务规则、权限判断              |
| `web`             | Server Function、页面 hooks、组件             | 复制业务规则                    |

### 依赖方向

```text
routes / api / mcp
        ↓
modules/<domain>/web | application
        ↓
@dam/contracts / @dam/domain / @dam/server-kit / @dam/media / @dam/notifications
        ↓
@dam/contracts → @dam/domain（唯一包间向下方向）
```

跨模块与包调用只允许：

```text
module A → module B/application（最小化）
src → @dam/contracts/* | @dam/domain/* | @dam/server-kit/* | @dam/media/* | @dam/notifications/* | @dam/collab/*
@dam/contracts → @dam/domain
@dam/server-kit → @dam/contracts
@dam/media / @dam/notifications / @dam/collab → @dam/contracts + @dam/domain + @dam/server-kit
@dam/worker → @dam/notifications + @dam/server-kit
```

禁止：

```text
module A → module B/infrastructure
components → modules/*/infrastructure
包内使用 #/ 或 @/ 应用路径别名
应用层直接引用 packages/*/src
mcp/tools → prisma / redis / mongo 直接访问
routes → prisma / redis / mongo 直接访问
```

分层规则由 `pnpm check` 中的 `scripts/check-architecture.mjs` 强制校验。

## 4. 命名与环境约束

- 服务端专用文件统一使用 `*.server.ts`，前端不得 import。
- `*.functions.ts` / `web/functions` 只允许做入口适配，不承载业务规则。
- `domain`、`contracts` 不引入 server-only 依赖。
- `application` 显式接收 `Actor`，不读取 cookie 或 Bearer token。
- `infrastructure` 可以被 application 调用；其他层不直接访问底层客户端。
- 新文件优先按业务域和层命名，不再按 `features` 堆叠。

## 5. 模块职责边界

| 模块            | 负责                                                    | 不负责                 |
| --------------- | ------------------------------------------------------- | ---------------------- |
| `auth`          | GitHub OAuth、session cookie、`getViewer()`、登录态     | 用户管理、MCP 权限     |
| `users`         | `users` 表、站点角色、用户管理 CRUD                     | MCP token、MCP 申请    |
| `blog`          | 文章、发布、审核、搜索、分享、浏览量                    | MCP 协议、MCP 工具注册 |
| `site`          | 个人资料、关于页、站点级 SEO 数据、站点内容缓存         | 作品集 CRUD            |
| `projects`      | 作品集项目 CRUD、排序、精选、封面、展示                 | GitHub API 实现        |
| `experience`    | 工作 / 实习经历、时间线                                 | 项目数据本身           |
| `github`        | GitHub API、repo、readme、activity、language stats      | GitHub MCP 工具定义    |
| `media`         | ImageKit 上传、路径规范、封面生成                       | Redis / Mongo 基础设施 |
| `notifications` | 站内通知、邮件、通知收件箱、Outbox consumer             | 业务事件产生方         |
| `mcp`           | MCP 平台、token、权限申请/审核、工具目录、所有 MCP 套壳 | 博客/项目等业务逻辑    |

关键拆分：

```text
features/site/content.server.ts
  ├── profile / about → modules/site
  └── projects CRUD   → modules/projects

features/projects/github-mcp/server.ts
  ├── GitHub API / repo / readme → modules/github
  └── GitHub MCP tools           → modules/mcp/servers/github
```

## 6. 三条入口共用 application service

```text
Web Server Function ─┐
REST API Route      ─┼─→ modules/<domain>/application/*
MCP Tool Handler    ─┘
```

三条入口共同遵守：

| 入口                | 负责                                              | 不负责                        |
| ------------------- | ------------------------------------------------- | ----------------------------- |
| Web Server Function | Cookie 登录态、页面参数、调用 application         | 业务规则、直接读写 DB         |
| REST API Route      | API 鉴权、版本、HTTP 状态码、DTO 序列化           | 业务规则、直接调用 repository |
| MCP Tool            | MCP 协议、工具 schema、权限声明、调用 application | 直接访问 PG / Redis / Mongo   |

统一 `Actor`：

```ts
export type ActorKind = "viewer" | "mcp-token" | "api-key" | "anonymous";

export interface Actor {
  kind: ActorKind;
  userId?: string;
  login?: string;
  email?: string;
  isOwner: boolean;
  permissions: readonly string[];
  requestId?: string;
}
```

阶段 6 落地位置：

- 统一契约与判断：`packages/contracts/src/auth/actor.ts`（`@dam/contracts/auth/actor`）（`Actor`、`ANONYMOUS_ACTOR`、`assertOwnerActor`、`assertActorPermission` 等）
- Web 入口适配：`src/modules/auth/application/actor.service.server.ts`（`getRequestActor`、`requireOwnerActor`）
- MCP 入口适配：`src/modules/mcp/application/actor.server.ts`（`actorFromMcpAuth`）
- 模块 contracts：`packages/contracts/src/{blog,site,projects,mcp}/*`（`@dam/contracts/*`）
- application service 显式接收 `Actor`，Web Server Functions 与 MCP Tool 共用；`getViewerMcpCapabilities` 归位至 `src/modules/mcp/application/capabilities.server.ts`

阶段 7 落地位置：

- REST API 入口：`src/routes/api/v1/{posts,posts.$slug,projects,site}.ts`，统一通过 `getRequestActor()` 与各模块 application service 读取公开内容，响应由 `@dam/server-kit/http/api-response.server.ts` 输出为 `{ data }` / `{ error }`（带 `X-API-Version: v1`）
- 博客公开 API DTO：`packages/contracts/src/blog/api.ts`（`@dam/contracts/blog/api`）（列表与详情均不暴露 `filePath`，详情正文沿用登录态预览规则）
- MCP 通用 runtime：`@dam/server-kit/mcp/http-handler.server.ts` 提供 `createStatelessMcpHandlers`（限流 → 鉴权 → 创建 server → 请求级上下文 → 无状态 Streamable HTTP）、`jsonRpcError`、`mcpMethodNotAllowed`、`mcpPreflight`、`getBearerToken`；blog 与 GitHub handler 复用该 runtime，远程套件继续使用 `remote-route.server.ts` 并共用响应 helper

阶段 8 落地位置：

- 认证 / 用户模块归位：`src/modules/auth/`（契约：`@dam/contracts/auth/viewer.ts`、`@dam/contracts/auth/api-key.ts`；`application/auth.service.server.ts`、`application/actor.service.server.ts`、`application/api-key.service.server.ts`、`application/api-key-actor.server.ts`、`infrastructure/session.server.ts`、`infrastructure/github-oauth.server.ts`、`infrastructure/api-keys.server.ts`、`web/functions.ts`、`web/api-key.functions.ts`、`web/use-viewer.ts`、`web/auth-pages.tsx`、`web/api-keys-panel.tsx`）；`src/modules/users/`（`infrastructure/users.server.ts`、`application/user.service.server.ts`、`@dam/contracts/users/user.ts`、`web/functions.ts`、`web/admin-users-panel.tsx`）
- API Key：PostgreSQL `api_keys` 表只存 SHA-256 哈希与前缀；站长 / 用户在 `/account/mcp/api-keys` 创建限时 Key（明文只返回一次），`/api/v1` 通过 `Authorization: Bearer dam_key_...` 或 `X-API-Key` 解析为 `Actor(kind="api-key")`，普通用户可授予的 scope 不超过自身 MCP 授权；新增 `/api/v1/me` 与 `POST /api/v1/posts`、`DELETE /api/v1/posts/$slug`（按 `posts:write` / `posts:publish` / `posts:delete` scope 校验）
- 用户管理：`/settings/manage?tab=users` 列出站点用户、文章 / 协作数量、MCP 档案摘要，支持站长修改用户站点角色（同步 `mcp_users.role`，保护最后一个站长且不能修改自己）；数据库 `users.role = OWNER` 会在 `getRequestActor` / `getViewerFn` 中生效，登录同步用户时不覆盖已提升的站长角色；提升的站长 `isOwner=true` 但 `isPrimaryOwner=false`，个人资料 / 关于页 / 作品集仅站点主所有者可编辑
- 通知 outbox：`outbox_events` 表 + `@dam/server-kit/outbox/outbox.server.ts`（事务内入队、原子领取、指数退避重试）；通知写入与 `notification.email` 事件同事务，由 `@dam/notifications/outbox.server.ts` 消费，创建后即时异步触发，`pnpm outbox:process` 与 `/api/internal/outbox`（`CRON_SECRET` 保护）负责补偿
- 邮件 Provider 适配：`@dam/server-kit/mail/types.ts`（`MailProvider` 契约）、`@dam/server-kit/mail/resend.server.ts`（Resend 实现）、`@dam/server-kit/mail/index.server.ts`（按环境变量解析 Provider，缺失时降级 skipped）；通知模板变量构造在 `@dam/notifications/email.server.ts`
- 通知 Web 入口：`packages/contracts/src/notifications/notification.ts`（`@dam/contracts/notifications/notification`）、`application/notification.service.server.ts`、`web/functions.ts`，全部改为接收 Actor

## 7. 数据职责与异步边界

| 存储 / 能力 | 角色                     | 原则                                       |
| ----------- | ------------------------ | ------------------------------------------ |
| PostgreSQL  | 事实源                   | 由各模块 infrastructure 封装；写失败不吞错 |
| Redis       | 版本化缓存               | application 编排失效；不可用时回源 PG      |
| MongoDB     | 博客读模型               | 失败回退 PG 或空列表，不整页崩溃           |
| ImageKit    | 媒体与 Markdown 原始文件 | 无配置时 fallback；上传失败不发布文章      |
| Outbox      | 站内可靠事件             | 事务内写业务表 + outbox，worker 投递并重试 |

MQ 的两种接入必须分开：

- 远程 MQ MCP 工具：`modules/mcp/servers/mq`，连接信息随调用传入，只读、超时、限流、SSRF 防护由平台层统一处理。
- 站内事件总线：`server/outbox` + worker + consumer，不在业务事务里直接 publish。

## 8. 迁移阶段与状态

| 阶段 | 内容                                                                                   | 状态         |
| ---- | -------------------------------------------------------------------------------------- | ------------ |
| 0    | 基线盘点：确认目录、依赖引用、生成产物与兼容边界                                       | 已完成       |
| 1    | 固化本规范文档与命名规则                                                               | 已落地本文档 |
| 2    | 基础设施归位：Redis / Mongo / Prisma / remote-network → `packages/server-kit`          | 已完成       |
| 3    | 拆 MCP：`projects/*-mcp` → `modules/mcp/servers/*`，GitHub 数据层 → `modules/github`   | 已完成       |
| 4    | 拆 blog：UI、application、infrastructure、functions 分层                               | 已完成       |
| 5    | 拆 site / projects，迁移并删除 `data/profile.ts`、`data/projects.ts`、`data/about.ts`  | 已完成       |
| 6    | 引入 contracts、Actor、application service                                             | 已完成       |
| 7    | 增加 `/api/v1` 与 MCP 通用 runtime                                                     | 已完成       |
| 8    | 用户管理 + 通知 outbox + 邮件 Provider 适配 + API Key                                  | 已完成       |
| 9    | 迁移剩余 `features`：media / experience / GitHub 首页组件 / about 分享到 `modules`     | 已完成       |
| 10   | 完善 `/api/v1` 写接口：文章更新 / 审稿 / 媒体上传 / 作品集与站点写接口 + 新 scopes     | 已完成       |
| 11   | 抽离 `@dam/contracts` / `@dam/domain` 纯契约与领域包，建立架构分层检查                 | 已完成       |
| 12   | 抽离 `@dam/server-kit` / `@dam/media` / `@dam/notifications`，worker / collab 仅依赖包 | 已完成       |

### 阶段 9 落地位置

- `@dam/media`（`packages/media/src/`）：`imagekit.server.ts`、`cover.server.ts`、`media.service.server.ts`；路径约定在 `@dam/domain/media/imagekit-paths.ts`
- `src/modules/experience/`：`@dam/domain/experience/experience.ts`、`seed/experience.seed.ts`、`web/components.tsx`
- `src/modules/github/web/`：`profile.functions.ts`（首页 GitHub 资料 / 贡献 / 动态）、`components.tsx`
- `src/modules/site/web/share-resume.tsx`：关于页简历分享组件
- `src/data/experience.ts` 已移除，经历数据归位到 `modules/experience/seed/experience.seed.ts`

### 阶段 10 落地位置

- 文章 API：`src/routes/api/v1/posts.ts`（`mine=true` 查询自己的文章）、`src/routes/api/v1/posts.$slug.ts`（新增 `PATCH` 局部更新，按 `posts:write` / `posts:publish` 校验；`source=true` 读取草稿 / 私有文章 Markdown 原文）
- 审核 API：`src/routes/api/v1/reviews.ts`（`GET` 待审核列表、`POST` 提交 / 通过 / 驳回）
- 媒体 API：`src/routes/api/v1/media.ts` + `@dam/media/media.service.server.ts`（`multipart/form-data` 上传，登记 `media_assets`）
- 作品集 / 站点写 API：`src/routes/api/v1/projects.ts`、`src/routes/api/v1/projects.$id.ts`、`src/routes/api/v1/site.ts`
- 通知 / 用户管理 API：`src/routes/api/v1/notifications.ts`、`notifications.$id.ts`、`notifications.read-all.ts`、`users.ts`、`users.$id.ts`
- OpenAPI / Swagger：`@dam/server-kit/http/openapi.server.ts`、`src/routes/api/v1/openapi[.]json.ts`、`src/routes/api-docs.tsx`（站点文档页面，随明暗主题适配，含获取 API Key 入口）
- `/api/v1` 限流：`@dam/server-kit/http/api-rate-limit.server.ts` + `@dam/server-kit/cache/redis.server.ts::consumeRateLimitBucket`（API Key / `dam_session` 会话 / 匿名设备指纹分层限额，全局设备指纹 + 纯 IP 兜底，Redis Lua 原子计数，内存降级）
- API Key scopes 扩展：`posts:read_own`、`posts:review`、`media:write`、`projects:write`、`site:write`、`notifications:read`、`notifications:write`、`users:read`、`users:write`

### 阶段 11 / 12 落地位置

- Workspace 包：`packages/contracts`、`packages/domain`、`packages/server-kit`、`packages/media`、`packages/notifications`、`packages/worker`、`packages/collab`，每个包自带 `README.md`。
- 架构校验：`scripts/check-architecture.mjs`（接入 `pnpm check` / `pnpm check:arch`）。
- 应用层 `src/server/`、`src/modules/*/contracts/`、`src/modules/*/domain/` 已移除；Prisma 生成目录为 `packages/server-kit/src/generated/prisma`。
- 常驻服务构建：worker / collab 的 tsdown 使用 `deps.alwaysBundle` 打包 `@dam/*` 源码，不依赖根 `src` alias。
- 详细说明：`docs/architecture/workspace-packages.md` 与 `packages/*/README.md`。

### 后续演进方向

- 将 `api_keys` 与 `mcp_access_tokens` 统一为用户级 Access Token / PAT 体系，保留 `audience`（`mcp` / `api` / `both`）与统一 scope 命名；`CRON_SECRET` 继续作为项目级内部任务密钥独立存在。

### 阶段 SOP

每次迁移遵守：

1. 先固定目标路径与依赖方向，确认旧路径兼容策略。
2. 小步移动文件，同步更新引用。
3. 不改变 URL、MCP 工具名、参数 schema、数据库表结构和缓存 key。
4. 验证 `pnpm check`、`pnpm lint:md`、`pnpm spell`、`pnpm exec tsc --noEmit`、`pnpm build`。
5. 关键入口做 smoke test；出问题优先回退或加 re-export，不在迁移中顺手改业务行为。

## 9. 合并前检查清单

```text
[ ] 新文件是否放在正确的 modules/<domain>/<layer>？
[ ] @dam/domain / @dam/contracts 是否保持零外部依赖与零应用引用？（由 pnpm check 校验）
[ ] 新代码是否从 @dam/* 包入口导入，而不是 packages/*/src 或旧 #/modules/*/contracts|domain？
[ ] application 是否显式接收 Actor，不读 cookie/token？
[ ] application 是否没有直接 import React / route？
[ ] infrastructure 是否只负责存储/外部服务？
[ ] Web / API / MCP 是否只调用 application，不复制权限逻辑？
[ ] MCP tool 是否没有直接访问 Prisma / Redis / Mongo？
[ ] 写操作是否有事务边界、缓存失效、幂等/重试策略？
[ ] 失败是否有降级路径，是否避免泄露密钥和堆栈？
[ ] 旧路径是否保留兼容 re-export 或 redirect？
[ ] pnpm check / pnpm lint:md / pnpm spell / tsc / build 是否通过？
[ ] MCP 客户端 smoke test 是否通过？
```
