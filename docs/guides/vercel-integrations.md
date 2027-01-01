# Vercel Integrations 接入教程（环境变量申请步骤）

本文记录本项目通过 **Vercel Integrations / Marketplace** 接入外部服务并自动注入环境变量的步骤。
所有集成均在 Vercel Dashboard 中完成，**开通后环境变量会自动写入对应 Vercel 项目**，无需手动抄写密钥。

当前接入的服务：

| 服务                    | Vercel Marketplace 集成 | 注入的主要变量                                       |
| ----------------------- | ----------------------- | ---------------------------------------------------- |
| MongoDB                 | **MongoDB Atlas**       | `MONGODB_URI`                                        |
| Supabase（含 Postgres） | **Supabase**            | `POSTGRES_*`、`SUPABASE_*`、`VITE_PUBLIC_SUPABASE_*` |
| Redis                   | **Upstash for Redis**   | `REDIS_URL`                                          |

> 说明：这些变量目前用于基础设施就绪与后续功能接入；代码中尚未读取时不影响现有页面运行（缺失即降级）。
> ImageKit、GitHub Token、GitHub OAuth 登录、`VITE_SITE_URL` 不是 Vercel Integration，仍在 Vercel → Settings → Environment Variables 手动配置。

## 0. 通用前提

1. 已把仓库部署到 Vercel，或本地已关联 Vercel 项目：
   ```bash
   pnpm dlx vercel link
   ```
2. 进入 Vercel Dashboard → 选择 DAM 项目 → **Settings → Integrations**（或 **Storage / Marketplace**）。
3. 如需**依次添加多个集成**，每次都在同一项目下操作，环境勾选保持一致（推荐 Production + Preview + Development）。
4. 集成添加完成后，环境变量会出现在 **Settings → Environment Variables**；新增或修改变量后需要 **Redeploy** 才生效。
5. 本地同步环境变量（会覆盖 `.env.local`，执行前确认其中没有未备份的本地值）：
   ```bash
   pnpm dlx vercel env pull .env.local
   ```
   也可以直接从 Vercel → Settings → Environment Variables 逐个复制到 `.env.local`。

## 1. MongoDB Atlas（`MONGODB_URI`）

1. Vercel Dashboard → DAM 项目 → **Marketplace**（或 Integrations）→ 搜索 **MongoDB Atlas** → **Add Integration**。
2. 按引导登录 / 注册 MongoDB Atlas 账号。
3. 选择或新建 Atlas Organization / Project；选择集群规格（个人项目可选免费 **M0**）与靠近用户的 Region（如 Singapore / Tokyo）。
4. 选择要连接的 Vercel 项目（DAM）与环境（Production / Preview / Development），确认授权。
5. 创建完成后，MongoDB Atlas 集成会自动注入：
   ```bash
   MONGODB_URI=mongodb+srv://<user>:<password>@<cluster>.mongodb.net/<db>?retryWrites=true&w=majority
   ```
6. 验证：Vercel → Settings → Environment Variables 中能看到 `MONGODB_URI`；本地拉到 `.env.local` 后重启 `pnpm dev`。

注意：

- Atlas 默认会为集成创建数据库用户并配置网络访问；如手动改动 Atlas 的 IP Access List / 用户密码，需同步更新连接串，否则连接会失败。
- `MONGODB_URI` 仅服务端使用，**禁止**加 `VITE_` 前缀。

## 2. Supabase（`POSTGRES_*`、`SUPABASE_*`、`VITE_PUBLIC_SUPABASE_*`）

1. Vercel Marketplace → 搜索 **Supabase** → **Add Integration**。
2. 登录 Supabase，选择已有组织或新建组织。
3. 选择已有 Supabase 项目，或按引导新建项目（填写项目名、数据库密码、Region）。
4. 选择连接的 Vercel 项目（DAM）与环境，确认授权，等待初始化完成。
5. 集成自动注入两类变量（与本仓库 `.env.local` 一致）：
   - **Postgres 连接串（Vercel Postgres 兼容命名）**
     ```bash
     POSTGRES_URL=postgres://...
     POSTGRES_URL_NON_POOLING=postgres://...
     POSTGRES_PRISMA_URL=postgres://...
     POSTGRES_POOLER_HOST=...
     POSTGRES_HOST=...
     POSTGRES_USER=...
     POSTGRES_PASSWORD=...
     POSTGRES_DATABASE=...
     ```
   - **Supabase 项目与密钥**
     ```bash
     SUPABASE_URL=https://<project-ref>.supabase.co
     SUPABASE_PROJECT_REF=<project-ref>
     SUPABASE_JWT_SECRET=...
     SUPABASE_ANON_KEY=...
     SUPABASE_SERVICE_ROLE_KEY=...
     SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
     SUPABASE_SECRET_KEY=sb_secret_...
     VITE_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
     VITE_PUBLIC_SUPABASE_ANON_KEY=...
     VITE_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
     ```
6. 验证：Vercel 环境变量列表中确认上述变量存在；本地 `vercel env pull .env.local` 后检查。

密钥边界：

- 可公开（可加 `VITE_PUBLIC_` 前缀下发浏览器）：`VITE_PUBLIC_SUPABASE_URL`、`VITE_PUBLIC_SUPABASE_ANON_KEY`、`VITE_PUBLIC_SUPABASE_PUBLISHABLE_KEY`。
- 仅服务端：`SUPABASE_SERVICE_ROLE_KEY`、`SUPABASE_SECRET_KEY`、`SUPABASE_JWT_SECRET`、`POSTGRES_PASSWORD` 及所有 `POSTGRES_*` 连接串。
- 新的 Supabase 项目优先使用 `sb_publishable_...` / `sb_secret_...`；`ANON_KEY` / `SERVICE_ROLE_KEY` 为兼容旧版保留。
- 若 Vercel 集成未自动生成 `VITE_PUBLIC_*` 命名，可在 Vercel 环境变量中手动新增同名别名（值分别对应公开 URL / anon key / publishable key），或在代码侧按需适配。

## 3. Upstash for Redis（`REDIS_URL`）

1. Vercel Marketplace → 搜索 **Upstash for Redis**（Upstash Redis）→ **Add Integration**。
2. 登录 / 注册 Upstash 账号。
3. 新建 Redis 数据库（个人项目可选免费档），选择与 Vercel 项目一致的 Region，命名如 `dam-redis`。
4. 选择连接的 Vercel 项目（DAM）与环境，确认授权。
5. 集成自动注入：
   ```bash
   REDIS_URL=rediss://default:<password>@<endpoint>:6379
   ```
   （TLS 连接串，前缀为 `rediss://`）
6. 验证：Vercel 环境变量中存在 `REDIS_URL`；本地同步后重启 `pnpm dev`。

注意：

- `REDIS_URL` 含密码，仅服务端使用，禁止 `VITE_` 前缀。
- 若在 Upstash 控制台轮换密码或删除数据库，需要重新同步 Vercel 中的环境变量并重新部署。

## 4. 认证（GitHub OAuth，非 Vercel Integration）

站点只提供 GitHub OAuth 登录。请在 GitHub → Settings → Developer settings → OAuth Apps 创建应用，然后把以下变量配置到 Vercel → Settings → Environment Variables（本地写入 `.env.local`）：

```bash
GITHUB_OAUTH_CLIENT_ID=...
GITHUB_OAUTH_CLIENT_SECRET=...
AUTH_SESSION_SECRET=... # 可用 openssl rand -base64 32 生成
```

Authorization callback URL 生产环境填 `https://dam.luhanxin.com/api/auth/github`，测试环境填 `https://test.dam.luhanxin.com/api/auth/github`，本地填 `http://localhost:3000/api/auth/github`。本地与线上环境不同时建议分别创建 OAuth App（测试环境推荐单独的 `DAM Test` OAuth App，并只在 `test` 分支环境变量中配置），或用 `GITHUB_OAUTH_REDIRECT_URI` 覆盖回调地址。详细步骤见 `docs/guides/development.md`「GitHub OAuth 登录配置」与「测试环境域名（test.dam.luhanxin.com）」。

## 5. 手动配置项（非 Integration）

以下变量在 Vercel → Settings → Environment Variables 手动新增，本地写入 `.env.local`：

| 变量                                                                                                                                              | 说明                                                                                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `IMAGEKIT_PUBLIC_KEY` / `IMAGEKIT_PRIVATE_KEY` / `IMAGEKIT_URL_ENDPOINT`                                                                          | ImageKit 控制台 Developer Options 获取                                                                                                              |
| `GITHUB_TOKEN` / `GITHUB_ORG_TOKEN`                                                                                                               | 获取步骤见 `docs/guides/development.md`「GitHub Token 获取与配置」                                                                                  |
| `GITHUB_OAUTH_CLIENT_ID` / `GITHUB_OAUTH_CLIENT_SECRET` / `AUTH_SESSION_SECRET`                                                                   | GitHub OAuth 登录配置，详见 `docs/guides/development.md`「GitHub OAuth 登录配置」                                                                   |
| `VITE_SITE_URL`                                                                                                                                   | 生产填 `https://dam.luhanxin.com`，`test` 分支填 `https://test.dam.luhanxin.com`，见 `docs/guides/custom-domain.md` 与 `docs/guides/development.md` |
| `RESEND_API_KEY` / `NOTIFICATION_FROM_EMAIL` / `RESEND_NOTIFICATION_TEMPLATE_ID` / `RESEND_ANNOUNCEMENT_TEMPLATE_ID` / `OWNER_NOTIFICATION_EMAIL` | Resend 通知与公告邮件配置，模板源文件与变量见 `docs/guides/resend-email.md`；未配置时自动跳过邮件                                                   |

## 6. 检查清单

- [ ] 已执行 `pnpm dlx vercel link` 关联项目（本地拉取环境变量需要）
- [ ] 三个集成（MongoDB、Supabase、Upstash Redis）已全部添加到 DAM 项目，环境勾选一致（Production / Preview / Development）
- [ ] Vercel → Settings → Environment Variables 能看到 `MONGODB_URI`、`POSTGRES_*`、`SUPABASE_*`、`VITE_PUBLIC_SUPABASE_*`、`REDIS_URL` 与 GitHub OAuth 登录相关变量
- [ ] 本地已执行 `pnpm dlx vercel env pull .env.local`（或手动复制），并重启 `pnpm dev`
- [ ] `.env.local` 未被提交（`.gitignore` 已忽略 `*.local`）
- [ ] 修改环境变量后已 Redeploy，线上生效
- [ ] 所有服务端密钥均未加 `VITE_` 前缀

## 7. 排查

- **Vercel 上页面读不到新变量**：环境变量只对之后的新部署生效，到 Deployments 执行 **Redeploy**。
- **本地拉取后 `.env.local` 里缺少某些变量**：检查集成是否勾选了对应环境（Development / Preview / Production），或重新在集成页面同步。
- **`vercel env pull` 覆盖了本地手填值**：执行前先备份 `.env.local`；拉取后再补回 ImageKit / GitHub 等手动变量。
- **前端拿不到 Supabase 公开 key**：确认变量名以 `VITE_` 开头；`NEXT_PUBLIC_` 在本项目不会暴露给浏览器。
- **数据库连接超时**：确认 Atlas / Supabase / Upstash 的网络访问策略与 Region，确认使用连接串中的 pooler 主机（如 `POSTGRES_URL` / `POSTGRES_POOLER_HOST`）或 TLS 端口。
