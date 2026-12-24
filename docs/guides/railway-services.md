# Railway 常驻服务（Collab + Outbox Worker）

站点 Web / SSR / Server Functions / REST API / MCP 仍部署在 Vercel；Railway 只承载需要长期在线进程的两个服务。PostgreSQL 继续使用现有数据库，共享缓存 / 限流仍使用 Upstash Redis（`REDIS_URL`），本阶段不引入 MQ。

## 1. 服务划分

| Railway 服务 | 入口                                                          | 职责                                                                                                                                     | 关键环境变量                                                                                                                                                                                                 |
| ------------ | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `collab`     | `packages/collab`（`@dam/collab`，tsdown → `dist/index.mjs`） | Hocuspocus WebSocket 服务：短时令牌握手鉴权、Yjs 增量同步、在线状态、草稿快照写入 `post_collab_documents`                                | `POSTGRES_URL_NON_POOLING`（推荐直连串；运行时兼容 `POSTGRES_URL` / `POSTGRES_PRISMA_URL`）、`COLLAB_TOKEN_SECRET`、可选 `PORT` / `COLLAB_STORE_DEBOUNCE_MS` / `COLLAB_STORE_MAX_DEBOUNCE_MS`                |
| `worker`     | `packages/worker`（`@dam/worker`，tsdown → `dist/index.mjs`） | 常驻轮询 `outbox_events` 的 `PENDING` 事件，复用 `processNotificationEmailOutbox`（原子领取、5 分钟过期锁恢复、指数退避、Resend 幂等键） | `POSTGRES_URL_NON_POOLING`（推荐直连串）、`REDIS_URL`（清理未读缓存）、`RESEND_API_KEY`、`NOTIFICATION_FROM_EMAIL`、`RESEND_NOTIFICATION_TEMPLATE_ID`、可选 `OUTBOX_POLL_INTERVAL_MS` / `OUTBOX_BATCH_LIMIT` |

> `worker` 不对外暴露公网端口；`collab` 需要在 Railway 生成 Public Domain，并把 `wss://` 地址配置到 Vercel 的 `COLLAB_WS_URL`。`COLLAB_TOKEN_SECRET` 必须在 Vercel 与 Railway 两侧保持一致。

## 2. Railway 配置

仓库内已提供两个 Dockerfile（构建上下文均为仓库根目录）：

- `deploy/railway/collab/Dockerfile`
- `deploy/railway/worker/Dockerfile`

每个服务对应的环境变量模板位于 `deploy/railway/collab/.env.example` 与 `deploy/railway/worker/.env.example`。在 Railway 项目里分别创建服务，Root Directory 保持仓库根目录，Dockerfile Path 指向对应文件；镜像内会执行 `pnpm install --frozen-lockfile --prod=false`、`pnpm db:generate` 与 `pnpm --filter @dam/<service> build`（tsdown 打包），最终以 `pnpm --filter @dam/<service> start` 运行 `dist/index.mjs`。`collab` 监听 `0.0.0.0:$PORT`（本地默认 `1234`），`worker` 无端口。

## 3. 数据库与接口

- 新增 Prisma 模型 `PostCollabDocument`（表 `post_collab_documents`）与 `NotificationType.POST_COLLABORATOR_INVITED`。
- 部署前先执行 `pnpm db:push` 同步表结构与枚举；否则邀请通知事务会因枚举缺失而失败（业务侧已 catch 并记录 warning，不会阻塞协作者写入）。
- Vercel Server Functions：
  - `createCollabSessionFn`：校验当前 Actor 对文章的可编辑权限后签发 10 分钟有效的握手令牌；首次协作时把现有 Markdown 转换为 Yjs 初始快照并写入 `post_collab_documents`（主键冲突时读取已落库快照，避免多端重复初始化），返回 `{ enabled, url, token, documentName, stateBase64, user }`；未配置 `COLLAB_WS_URL` / `COLLAB_TOKEN_SECRET` 时返回 `enabled: false` 降级。浏览器编辑器通过 `@hocuspocus/provider` + TipTap `Collaboration` / `CollaborationCaret` 实时同步正文与远程光标，并支持令牌临近过期时自动刷新；`COLLAB_STORE_DEBOUNCE_MS` 只影响快照落库防抖，不影响 WebSocket 实时广播。
  - `inviteCollaboratorFn`：站长或文章作者邀请站点用户；写入 `post_collaborators`，并通过 `createNotification` 写站内通知与 `outbox_events`，`dedupeKey` 为 `post-collaborator-invited:<postId>:<userId>`。
- 协作服务端 `onAuthenticate` 会再次校验令牌签名、文档名与数据库权限（站长 / 作者 / 协作者），不信任浏览器传入的身份。

## 4. 本地调试

```bash
# 构建两个 workspace 包（tsdown）
pnpm build:services

# Outbox worker（连接 .env.local 中的 PostgreSQL / Resend）
pnpm outbox:worker

# Hocuspocus 协作服务（本地端口默认 1234）
COLLAB_TOKEN_SECRET=dev-secret pnpm collab:server
```

本地 `.env.local` 中可配置 `COLLAB_WS_URL=ws://localhost:1234` 与 `COLLAB_TOKEN_SECRET=dev-secret`，供 Vercel 侧签发令牌使用。完整本地一键栈（PostgreSQL + Redis + Web + Collab + Worker + Caddy HTTPS）见 `docs/guides/local-docker.md`。未部署 Railway 时，现有 GitHub Actions 每 5 分钟调用 `/api/internal/outbox` 的补偿继续有效，可保留作为兜底。
