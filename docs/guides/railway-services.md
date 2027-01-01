# Railway 常驻服务（Collab + Outbox Worker）

站点 Web / SSR / Server Functions / REST API / MCP 仍部署在 Vercel；Railway 只承载需要长期在线进程的两个服务。PostgreSQL 继续使用现有数据库，共享缓存 / 限流仍使用 Upstash Redis（`REDIS_URL`），本阶段不引入 MQ。

## 1. 服务划分

| Railway 服务 | 入口                                                          | 职责                                                                                                                                                                                                                                                                                                                   | 关键环境变量                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------ | ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `collab`     | `packages/collab`（`@dam/collab`，tsdown → `dist/index.mjs`） | Hocuspocus WebSocket 服务：短时令牌握手鉴权、Yjs 增量同步、在线状态、草稿快照写入 `post_collab_documents`                                                                                                                                                                                                              | `POSTGRES_URL_NON_POOLING`（推荐直连串；运行时兼容 `POSTGRES_URL` / `POSTGRES_PRISMA_URL`）、`COLLAB_TOKEN_SECRET`、可选 `PORT` / `COLLAB_STORE_DEBOUNCE_MS` / `COLLAB_STORE_MAX_DEBOUNCE_MS`                                                                                                                                                                                                                                                          |
| `worker`     | `packages/worker`（`@dam/worker`，tsdown → `dist/index.mjs`） | 常驻轮询 `outbox_events` 的 `PENDING` 事件并处理 `notification.email` / `announcement.email`（原子领取、5 分钟过期锁恢复、指数退避、Resend 幂等键，回写 `announcement_recipients` 投递状态）；周期性补发冷却后的 `FAILED` 邮件事件（默认 10 分钟冷却、最多 3 轮、最长 24 小时）、对账卡死 `sending` 公告与永久失败保护 | `POSTGRES_URL_NON_POOLING`（推荐直连串）、`REDIS_URL`（清理未读缓存）、`RESEND_API_KEY`、`NOTIFICATION_FROM_EMAIL`、`RESEND_NOTIFICATION_TEMPLATE_ID`、`RESEND_ANNOUNCEMENT_TEMPLATE_ID`（公告模板，默认 `dam-announcement`）、可选 `OUTBOX_POLL_INTERVAL_MS` / `OUTBOX_BATCH_LIMIT` / `OUTBOX_MAINTENANCE_INTERVAL_MS` / `OUTBOX_RETRY_COOLDOWN_MS` / `OUTBOX_MAX_RECOVERY_ATTEMPTS` / `OUTBOX_RECOVERY_MAX_AGE_MS` / `ANNOUNCEMENT_SENDING_STALE_MS` |

> `worker` 不对外暴露公网端口；`collab` 需要在 Railway 生成 Public Domain，并把 `wss://` 地址配置到 Vercel 的 `COLLAB_WS_URL`。`COLLAB_TOKEN_SECRET` 必须在 Vercel 与 Railway 两侧保持一致。

## 2. Railway 配置

仓库内已提供两个 Dockerfile（构建上下文均为仓库根目录）：

- `deploy/railway/collab/Dockerfile`
- `deploy/railway/worker/Dockerfile`

每个服务对应的环境变量模板位于 `deploy/railway/collab/.env.example` 与 `deploy/railway/worker/.env.example`。在 Railway 项目里分别创建服务，Root Directory 保持仓库根目录，Dockerfile Path 指向对应文件；镜像内会执行 `pnpm install --frozen-lockfile --prod=false`、`pnpm db:generate` 与 `pnpm --filter @dam/<service> build`（tsdown 打包），最终以 `pnpm --filter @dam/<service> start` 运行 `dist/index.mjs`。`collab` 监听 `0.0.0.0:$PORT`（本地默认 `1234`），`worker` 无端口。

## 3. 数据库与接口

- 新增 Prisma 模型 `PostCollabDocument`（表 `post_collab_documents`）与 `NotificationType.POST_COLLABORATOR_INVITED`；`outbox_events` 新增 `recovery_attempts` / `permanent_failure` 字段用于失败邮件补发与永久失败保护。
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

## 5. 可选：RAG 外部存储与托管数据库

RAG 工作区的 data-store / vector-store / graph-store 由用户在工具集配置页按工作区填写，连接串加密后存平台 PostgreSQL，不经过 Railway 环境变量。平台知识库始终使用平台 PostgreSQL 与平台向量列；外部 vector-store / graph-store 只接管**工作区上传文档**的向量与图谱。Web 部署在 Vercel，访问不到 Railway 私网（`*.railway.internal`），且存储地址校验会拒绝私网主机，因此外部存储必须暴露公网 HTTPS/TCP 入口并开启认证。

服务器资源紧张时优先选托管云服务，不在 Railway 常驻容器。不配置外部存储时 RAG 仍回退平台存储运行。

### 5.1 Qdrant Cloud（推荐，当前代码直接兼容）

- 提供免费集群（资源较小，闲置一周自动暂停、长期不活跃会被回收，具体额度以官网为准）。
- 在控制台创建集群，复制 Cluster URL 与 API key，在 RAG 配置页「向量存储」填写：
  `qdrant+s://<apiKey>@<cluster-id>.cloud.qdrant.io:6333?collection=dam_rag_chunks`
- 测试连接只请求 `/collections`；首次上传文档时自动创建集合 `dam_rag_chunks`（维度取当前 embedding 模型，距离 Cosine）。已有同名集合但维度不同会写入失败，需删除集合或换 `collection=` 名称。
- 限制：只接管工作区文档向量；平台知识库向量仍在平台 PostgreSQL。

### 5.2 Neo4j AuraDB（免费档可用，仅 HTTPS 443）

- 提供 AuraDB Free 档（约 20 万节点 / 40 万关系 / 1 GiB 存储）。创建实例后保存用户名 `neo4j` 与密码，在 RAG 配置页「图谱存储」填写：
  `https://neo4j:<password>@<instance-id>.databases.neo4j.io/db/neo4j`
  （密码含特殊字符需 URL 编码；不要写 `:7474` 或 `neo4j+s://`，Aura 只支持 HTTPS 443。）
- Aura 不支持旧的 `/tx/commit` HTTP 事务接口；适配器对 `*.databases.neo4j.io` 自动改用 Query API `/db/neo4j/query/v2`，自建 Neo4j 旧接口返回 404/405/410 时也会自动回退。
- Neo4j 无表结构，上传时自动 `MERGE` 节点与关系，不自动建索引。数据量增大后可在控制台手动执行：
  ```cypher
  CREATE CONSTRAINT dam_chunk_id IF NOT EXISTS FOR (c:DamChunk) REQUIRE c.id IS UNIQUE;
  CREATE INDEX dam_chunk_base IF NOT EXISTS FOR (c:DamChunk) ON (c.baseId);
  CREATE INDEX dam_chunk_doc IF NOT EXISTS FOR (c:DamChunk) ON (c.documentId);
  CREATE INDEX dam_term_base_name IF NOT EXISTS FOR (t:DamTerm) ON (t.baseId, t.name);
  ```

### 5.3 在 Railway 自建（可选，计量资源，需公网暴露）

| 服务   | 镜像 / 模板                                                             | 持久化卷          | 关键环境变量                                               | 公网入口                                       | 连接串示例                                                       |
| ------ | ----------------------------------------------------------------------- | ----------------- | ---------------------------------------------------------- | ---------------------------------------------- | ---------------------------------------------------------------- |
| Qdrant | 仓库 `deploy/railway/qdrant/Dockerfile` 或 Docker Image `qdrant/qdrant` | `/qdrant/storage` | `QDRANT__SERVICE__API_KEY=<随机长串>`                      | Railway HTTP Domain（目标端口 6333，自动 TLS） | `qdrant+s://<apiKey>@<railway-domain>?collection=dam_rag_chunks` |
| Neo4j  | 模板 `neo4j-railway-template` 或 Docker Image `neo4j:5`                 | `/data`           | `NEO4J_AUTH=neo4j/<password>`，按内存设置 heap / pagecache | Railway TCP Proxy（映射 7474）或 HTTPS Domain  | `neo4j://neo4j:<password>@<tcp-proxy-host>:<port>/db/neo4j`      |

Qdrant 部署步骤（当前阶段只接 Qdrant，Neo4j / Graph Store 暂缓）：

1. Railway 项目内新建服务，Dockerfile Path 填 `deploy/railway/qdrant/Dockerfile`（Root Directory 保持仓库根目录），或直接使用 Docker Image `qdrant/qdrant:v1.16.1`。
2. 服务 Variables 参考 `deploy/railway/qdrant/.env.example`，至少设置 `QDRANT__SERVICE__API_KEY`。
3. 挂载 Volume 到 `/qdrant/storage`；Networking 生成 HTTP Domain，目标端口 `6333`，Healthcheck Path 可填 `/readyz`。
4. 在站点「工具集 → 配置 → 自定义存储 → Vector Store」填 `qdrant+s://<apiKey>@<railway-domain>?collection=dam_rag_chunks`（或 `?apiKey=<apiKey>&collection=dam_rag_chunks`），先测试连接再保存；Graph Store 留空。
5. 到「离线构建」上传一份新的工作区文档触发自动建集合，之后 Chat 应显示「混合检索」。

- Qdrant / Neo4j 都需要挂载持久化卷，否则重新部署会丢数据；Neo4j 内存开销明显高于 Qdrant，Railway 试用额度有限，建议仅用于验证。
- 自建服务不要关闭认证；连接串含凭据，配置页保存时加密、展示时脱敏，测试连接与写入日志会抹掉连接串。
- 若未来希望把 Railway 内部服务作为**平台默认**外部存储（而不是每个工作区手填），需要在服务端增加环境变量默认配置与管理员开关；当前实现没有该默认路由，部署服务不会自动改变 RAG 行为。
