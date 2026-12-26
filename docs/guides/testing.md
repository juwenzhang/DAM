# 测试体系指南

项目测试体系统一基于 **Rstest 1.0**（`@rstest/core`）与 **`@rstest/playwright` 1.0**，覆盖单元测试、集成测试、E2E 功能测试与视觉回归测试。

## 1. 技术选型

| 层级     | 工具                                  | 配置                   | 说明                                                         |
| -------- | ------------------------------------- | ---------------------- | ------------------------------------------------------------ |
| 单元测试 | Rstest 1.0                            | `rstest.config.ts`     | 纯函数 / 领域逻辑，Node 环境，不触网、不连数据库             |
| 集成测试 | Rstest 1.0 + `rstest.mock`            | `rstest.config.ts`     | 以模块 mock 隔离 Redis / Prisma / 外部服务，验证应用服务逻辑 |
| E2E 功能 | `@rstest/playwright` 1.0 + Playwright | `rstest.e2e.config.ts` | 真实浏览器访问生产构建（`vite preview`），验证路由与交互     |
| 视觉回归 | Playwright 截图 + `sharp` 像素对比    | `tests/e2e/visual.ts`  | 按平台维护 PNG 基线，超阈值输出 actual / diff 便于排查       |

### 为什么暂不引入 MSW 等 Mock Server SDK

- 站点核心数据链路走 TanStack Start **Server Functions**，大部分逻辑在服务端应用服务里；Rstest 的 `rstest.mock` / `rstest.mocked` 直接隔离 Prisma、Redis 与第三方模块，比维护一套 HTTP mock server 更贴近真实调用路径。
- 浏览器侧需要隔离的外部请求（ImageKit、Google Fonts、图标 CDN 等）由 `tests/e2e/helpers.ts` 的 `page.route` 统一拦截，视觉测试返回固定占位图，结果确定且无需额外 SDK。
- 当未来需要对外提供公开 HTTP API（如 oRPC）并为前端提供契约级 mock 时，再评估引入 MSW；当前阶段保持依赖最小化。

## 2. 目录结构

```text
tests/
  setup/node-env.ts          # 单元 / 集成测试前清空真实外部服务环境变量
  unit/                      # 纯函数、领域模型、种子数据、SEO 工具
  integration/               # 应用服务 + 数据访问（mock Redis / Prisma / 外部模块）
  e2e/
    global-setup.ts          # 启动 / 停止 vite preview（隔离后端，使用 seed fallback）
    helpers.ts               # 外部请求拦截、页面稳定等待
    visual.ts                # 视觉回归断言（截图 + sharp 像素 diff）
    functional.test.ts       # 导航、主题、国际化、筛选、404、重定向、移动端
    seo.test.ts              # robots / sitemap / llms.txt / meta / JSON-LD
    visual.test.ts           # 视觉回归用例
    __screenshots__/         # 视觉基线（按平台区分，如 name.darwin.png / name.linux.png）
```

## 3. 常用命令

```bash
# 单元 + 集成（无需数据库 / Redis / 浏览器）
pnpm test
pnpm test:watch
pnpm test:unit
pnpm test:integration

# E2E（需要已有构建产物，先执行 pnpm build）
pnpm build
pnpm test:e2e

# 只更新视觉基线（当前平台）
pnpm test:e2e:visual:update
# 等价命令
UPDATE_SNAPSHOTS=1 pnpm test:e2e
```

> E2E 的 `globalSetup` 会自动检查 `.output`，缺失时直接报错并提示先 `pnpm build`。

## 4. E2E 环境隔离

`tests/e2e/global-setup.ts` 启动 `vite preview --host 127.0.0.1 --port 4173 --strictPort`，并做以下隔离：

- 清空 PostgreSQL / Redis / MongoDB / ImageKit / GitHub Token / Resend / Collab 等后端环境变量，让页面读取 seed fallback，不触碰真实数据。
- 设置 `VITE_SITE_URL=https://dam.luhanxin.com`，保证 canonical / sitemap 等断言稳定。
- 设置 `NODE_USE_ENV_PROXY=1` 与不可达代理，让预览服务外部的 GitHub 等请求快速失败并走页面 fallback，避免等待超时。
- 浏览器侧通过 `stubExternalRequests(page)` 拦截所有非 localhost 请求：图片返回固定 SVG 占位图，其余外部 API 中止；视觉测试允许字体请求以固定排版字体。
- 可通过 `E2E_PORT` / `E2E_BASE_URL` 覆盖默认端口和地址。

## 5. 视觉回归

### 工作方式

`expectVisualMatch(page, name, options)`（`tests/e2e/visual.ts`）：

- 截图前隐藏滚动条、禁用动画 / 过渡 / 光标，等待 `rise-in` 入场完成与字体加载。
- 默认只截首屏视口，避免长页面懒加载与内容波动；可按需传 `fullPage: true`。
- 基线路径：`tests/e2e/__screenshots__/<name>.<platform>.png`（`darwin` / `linux` 各自维护，避免系统字体与抗锯齿差异）。
- 默认容差：单像素通道差阈值 `0.15`，差异像素比例 `maxDiffPixelRatio` 默认 `1%`。
- 失败时输出 `__actual__/<name>.<platform>.actual.png` 与 `__diff__/<name>.<platform>.diff.png`（均已 gitignore），并抛出包含路径与差异比例的清晰错误。
- 首跑缺少基线时会写出 actual 并提示生成基线；CI 不会自动创建基线，必须提交对应平台基线文件。

### 更新基线流程

1. 确认当前代码与页面效果符合预期。
2. 在目标平台执行 `pnpm test:e2e:visual:update`。
3. 检查生成的 PNG 差异（确认没有把坏页面写成基线）。
4. 提交 `tests/e2e/__screenshots__/*.png`。

### Linux 基线

CI 的 E2E job 运行在固定 `node:24-bookworm-slim` 容器中，并安装 `fonts-noto-cjk`，与本地生成 Linux 基线时的环境保持一致（Debian bookworm + 同一版本 Chromium + 同一套字体）。新增视觉用例或 UI 改版后，需要在相同环境中重新生成 `*.linux.png` 基线，否则 CI 会因缺少基线或像素差异失败。

## 6. 编写约定

- 测试显式导入 `describe` / `expect` / `test` / `rstest`，不使用全局变量（`globals: false`）。
- 单元 / 集成测试通过 `tests/setup/node-env.ts` 在运行前清空外部服务变量；需要验证缓存、数据库 fallback 时，用 `rstest.mock` mock 对应模块并断言调用与降级行为。
- 集成测试重点覆盖：缓存命中 / 失效、DB 异常 fallback、权限校验、输入校验、写入后的缓存刷新与幂等 seed。
- E2E 不依赖真实数据库与第三方网络，不执行写库操作；交互测试优先使用可访问性角色与文案定位（`getByRole` / `getByText`）。
- 新增外部请求场景时，先扩展 `helpers.ts` 的拦截策略，避免测试随机失败。
- 视觉基线按平台区分，不要跨平台拷贝；改动通用样式后应同步更新两个平台基线。

## 7. CI / CD 集成

`.github/workflows/ci.yml`：

- `verify` job：安装依赖 → Biome / Markdown / cspell 检查 → `pnpm build` → `pnpm test`（单元 + 集成）→ TypeScript 类型检查 → PR 标题校验。
- `e2e` job：运行在 `node:24-bookworm-slim` 容器（固定渲染环境）中，安装 git / `fonts-noto-cjk`、pnpm 依赖与 Chromium headless shell，执行 `vite build` 后运行 `pnpm test:e2e`；失败时上传 `.rstest/playwright-traces`、`tests/e2e/__screenshots__/__actual__` 与 `__diff__` 作为排查产物。

本地提交前建议至少执行：

```bash
pnpm check
pnpm spell
pnpm test
pnpm build
pnpm exec tsc --noEmit
pnpm test:e2e
```
