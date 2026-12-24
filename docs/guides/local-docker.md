# 本地 Docker Compose 一键开发环境（含 Caddy HTTPS）

根目录 `docker-compose.yml` 提供一套可一键启动的本地开发栈，覆盖 PostgreSQL、Redis、Web（Vite）、Hocuspocus 协作服务、Outbox worker 与 Caddy HTTPS 反代。Caddy 配置位于 `deploy/caddy/Caddyfile`，本地 compose 环境变量模板位于 `deploy/docker/.env.example`。

## 1. 包含哪些服务

| 服务       | 镜像 / Dockerfile                  | 端口（宿主）             | 作用                                                 |
| ---------- | ---------------------------------- | ------------------------ | ---------------------------------------------------- |
| `postgres` | `postgres:17-alpine`               | `${POSTGRES_PORT:-5432}` | 本地 PostgreSQL，首次启动自动建库 `dam` / 用户 `dam` |
| `redis`    | `redis:7-alpine`                   | `${REDIS_PORT:-6379}`    | 本地缓存 / 限流，禁用持久化（纯缓存用途）            |
| `migrate`  | `deploy/docker/web.Dockerfile`     | —                        | 一次性任务：`prisma db push` + 站点内容 seed         |
| `web`      | `deploy/docker/web.Dockerfile`     | 仅内部 3000              | `pnpm dev:domain`，由 Caddy 反代                     |
| `collab`   | `deploy/railway/collab/Dockerfile` | 仅内部 1234              | Hocuspocus WebSocket，走 Caddy `/collab*`            |
| `worker`   | `deploy/railway/worker/Dockerfile` | —                        | Outbox 常驻轮询                                      |
| `caddy`    | `caddy:2-alpine`                   | 80 / 443 / 443 udp       | 本地内部 CA 签发证书，反代 Web 与 `/collab*`         |

`web`、`collab`、`worker` 都从仓库根目录构建；`collab` / `worker` 在镜像内通过 pnpm workspace 与 tsdown 打包后运行 `dist/index.mjs`。

## 2. 一键启动

前置准备：

1. 本机已安装 Docker Desktop 或 Docker Engine + Compose v2，且 `dam.luhanxin.com` 解析到 `127.0.0.1`：

   ```bash
   # macOS / Linux
   echo "127.0.0.1 dam.luhanxin.com" | sudo tee -a /etc/hosts
   ```

2. 准备环境变量：复制仓库根目录 `.env.example` 为 `.env.local`（或参考 `deploy/docker/.env.example` 中列出的 compose 相关项），按需填写 ImageKit / GitHub OAuth / Resend 等外部服务配置。未填的外部服务会按代码中的降级逻辑跳过。

启动：

```bash
pnpm local:up
# 等价于 docker compose up --build
```

首次构建会安装依赖并生成 Prisma Client；`migrate` 会自动执行 `prisma db push` 与 `seed-site-content.ts`（幂等）。启动顺序：`postgres` / `redis` 健康 → `migrate` 完成 → `web` / `collab` / `worker` → `caddy`。

信任 Caddy 内部 CA（首次一次）：

```bash
pnpm local:ca
# 等价于从 caddy 容器导出 root.crt 并安装到 macOS Keychain / Linux CA store
```

然后访问：

- 站点：`https://dam.luhanxin.com`
- 协作 WebSocket：`wss://dam.luhanxin.com/collab`（compose 中的 `web` 已自动注入 `COLLAB_WS_URL` 与 `COLLAB_TOKEN_SECRET`）

停止：

```bash
pnpm local:down                  # 保留数据库 / Caddy 证书卷
docker compose down -v           # 连同 PostgreSQL 数据一起清空
```

## 3. 环境变量约定

- `web` / `collab` / `worker` 通过 `env_file` 读取 `.env.local`（文件不存在时忽略）。
- 数据库与 Redis 默认指向 compose 内服务；如需连接云端 Supabase / Upstash，显式覆盖：
  - `DAM_LOCAL_POSTGRES_URL`（同时注入 `POSTGRES_URL` / `POSTGRES_PRISMA_URL` / `POSTGRES_URL_NON_POOLING`）
  - `DAM_LOCAL_REDIS_URL`
  - 例如：`DAM_LOCAL_POSTGRES_URL=postgresql://... docker compose up --build`
- Caddy 上游可用 `DAM_UPSTREAM` / `COLLAB_UPSTREAM` 覆盖。
- `COLLAB_TOKEN_SECRET` 默认使用本地占位值 `dam-local-collab-secret`，`web` 与 `collab` 共用同一值；可通过宿主机环境变量覆盖。

## 4. 宿主机热更新模式

日常写代码时可以在宿主机跑 Vite，只让 compose 提供基础设施与 HTTPS 反代：

```bash
# 1. 启动基础设施
docker compose up -d postgres redis migrate

# 2. 宿主进程连接 compose 的 PostgreSQL / Redis（也可写进 .env.local）
POSTGRES_URL=postgresql://dam:dam@127.0.0.1:5432/dam \
POSTGRES_PRISMA_URL=postgresql://dam:dam@127.0.0.1:5432/dam \
POSTGRES_URL_NON_POOLING=postgresql://dam:dam@127.0.0.1:5432/dam \
REDIS_URL=redis://127.0.0.1:6379 \
COLLAB_WS_URL=wss://dam.luhanxin.com/collab \
COLLAB_TOKEN_SECRET=dam-local-collab-secret \
pnpm dev:domain
```

再启动本地协作服务（需要时）：

```bash
COLLAB_TOKEN_SECRET=dam-local-collab-secret pnpm collab:server
```

并让 Caddy 指向宿主机进程：

```bash
DAM_UPSTREAM=host.docker.internal:3000 \
COLLAB_UPSTREAM=host.docker.internal:1234 \
docker compose up -d caddy
```

## 5. Vite + mkcert 直连 HTTPS 模式

不经过 Caddy 时，可参考 infra-sso 的 `vite-plugin-mkcert` 方案，让 Vite 直接以 HTTPS 监听本地域名：

```bash
# .env.local
VITE_DEV_HTTPS=true

pnpm dev:https
# 或 pnpm dev；访问 https://dam.luhanxin.com:3000
```

- `vite.config.ts` 在 `VITE_DEV_HTTPS=true` 时加载 `vite-plugin-mkcert`，自动签发 `dam.luhanxin.com` 与 `localhost` 证书到 `./certs`（已加入 `.gitignore` / `.dockerignore`）。
- 该模式由插件自动注入 `server.https`，首次运行需要在本地安装 mkcert 证书；与 Caddy 模式二选一即可。
- compose 中的 `web` 会强制 `VITE_DEV_HTTPS=false`，避免容器内 Vite 与 Caddy 重复终止 TLS。

## 6. 相关命令

| 命令                  | 说明                                              |
| --------------------- | ------------------------------------------------- |
| `pnpm local:up`       | 构建并启动整套 compose                            |
| `pnpm local:down`     | 停止并移除容器（保留卷）                          |
| `pnpm local:ca`       | 导出 Caddy 根证书并加入系统信任库                 |
| `pnpm build:services` | 用 tsdown 构建 `@dam/worker` 与 `@dam/collab`     |
| `pnpm outbox:worker`  | 构建并启动 Outbox worker（本地直连 `.env.local`） |
| `pnpm collab:server`  | 构建并启动 Hocuspocus 协作服务                    |
