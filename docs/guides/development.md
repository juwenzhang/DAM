# 开发指南

## 环境
- Node.js（建议与 `@types/node` 版本保持一致）
- pnpm ≥ 9（lockfileVersion 9.0）

## 启动
```bash
pnpm install
pnpm dev
```

## 常用命令
- `pnpm add <pkg>`：新增依赖
- `pnpm build`：构建（同时重新生成 `src/routeTree.gen.ts`）
- `pnpm preview --port 4173`：预览生产构建（验证 SSR / 404 / SEO 输出）
- `pnpm exec tsc --noEmit`：TypeScript 类型检查
- `pnpm check` / `pnpm lint` / `pnpm format`：Biome 检查 / 格式
- `pnpm generate-bg`：重新合成全站背景图

## 环境变量
复制 `.env.example` 为 `.env.local`，按 `.env.example` 中的变量填写：

| 变量 | 用途 | 必需 |
|---|---|---|
| `IMAGEKIT_PUBLIC_KEY` | ImageKit 公共 key | 接 ImageKit 时 |
| `IMAGEKIT_PRIVATE_KEY` | ImageKit 私有 key（仅服务端） | 接 ImageKit 时 |
| `IMAGEKIT_URL_ENDPOINT` | ImageKit 端点 URL | 接 ImageKit 时 |
| `GITHUB_TOKEN` | GitHub API 访问令牌（作品集 / commit / 活动图 / 统计） | 推荐（未配置会走未认证限额） |
| `GITHUB_ORG_TOKEN` | 可选：访问组织仓库（`lhx-space`）的专用 token；不填复用 `GITHUB_TOKEN` | 组织有 token 策略限制时 |
| `VITE_SITE_URL` | 站点公开地址（SEO 的 canonical / og:image / sitemap / robots 使用） | 线上推荐（未填回退 `https://dam-juwenzhang.vercel.app`） |

规则：密钥只放服务端环境变量，不要加 `VITE_` 前缀；`.env.local` 已被 `.gitignore` 忽略，禁止提交。
例外：`VITE_SITE_URL` 是公开的站点地址，不是密钥，可以加 `VITE_` 前缀以便浏览器端生成绝对 URL。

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
5. 验证：访问 `/projects` 应看到全仓库语言占比柱状图与动态统计；进入任意项目详情页应看到全历史活动折线图与提交记录。
6. 线上配置（Vercel）：Project → **Settings** → **Environment Variables** → 新增 `GITHUB_TOKEN`（Production / Preview 按需勾选）→ 保存后重新部署。

说明：
- 未配置时走未认证请求，限额 **60 次/小时**，容易 403（页面会降级显示空数据）；配置后限额 **5000 次/小时**。
- **组织仓库（lhx-space）token 策略**：部分组织禁止「有效期 > 366 天的 fine-grained token」访问；如遇到 403 `forbids access via a fine-grained personal access tokens if the token's lifetime is greater than 366 days`，可重新生成一个有效期 ≤ 366 天的 fine-grained token 作为 `GITHUB_ORG_TOKEN`（或使用 Classic token），与个人 `GITHUB_TOKEN` 分开配置。
- 作品集统计只计入自有仓库（**排除 fork**），范围包括个人 `juwenzhang` 与组织 `lhx-space` 的仓库。
- 服务端有内存缓存：仓库概览 30 分钟、仓库信息 5 分钟、活动数据 10 分钟。

## SEO / GEO 与路由体验约定

- 新增页面：用 `src/lib/seo.ts` 的 `pageHead()` 输出唯一 title / description / canonical / OG / Twitter / JSON-LD；具体清单和 JSON-LD 映射见 `docs/guides/seo-geo.md`。
- 异步路由：`loader` 写在 `head` 之前；配置 `pendingComponent`（复用 `src/components/layout/RouteStates.tsx` 的骨架屏或新增）；不存在资源在 loader 中 `throw notFound()` 以返回 404 状态码。
- 错误兜底：`src/router.tsx` 已配置全局 `RouteError` / `PageSkeleton` / `RouteNotFound`。
- 预加载：站点默认 `defaultPreload: "intent"` + `defaultPreloadStaleTime: 30_000`；新增内部 `<Link>` 显式加 `preload="intent"`。
- 站点文件：`/robots.txt`、`/sitemap.xml`、`/llms.txt` 是服务端路由，改静态页面清单时同步更新 `src/routes/sitemap[.]xml.ts` 与 `src/routes/llms[.]txt.ts`。
- 验证流程：`pnpm exec tsc --noEmit` → Biome → `pnpm build` → `pnpm preview` 后 curl 检查 SSR head、404 状态码与上述三个站点路由（详见 `docs/guides/seo-geo.md` 第 6 节）。
- 线上配置：Vercel 环境变量里设置 `VITE_SITE_URL` 为真实域名；上线后用 Search Console 提交 sitemap，并用 Schema Validator / 社交调试工具检查。

## 排查
- 如果存在 package-lock.json，删除后重新 pnpm install
- 密钥缺失时使用 mock 数据 / 空状态降级
- 作品集图表显示「暂无数据」：先检查 `GITHUB_TOKEN` 是否已配置并重启 dev server；再看是否触发 GitHub 限流
- canonical / og:image 域名不对：检查 `VITE_SITE_URL` 是否配置并重新构建部署
- 新增路由后类型提示 `loaderData` 为 `undefined`：确认 `loader` 写在 `head` 之前，并重新执行 `pnpm build` 刷新 `routeTree.gen.ts`
- 生产环境内容读取失败：不要在 Server Function 里用 `fs.readFile` 读 `src/data` 相对路径，改用 Vite `import.meta.glob` 构建期内联（参考 `src/features/blog/content.ts`）
