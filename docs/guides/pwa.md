# PWA（可安装 Web App）

站点通过 Web App Manifest + 自研 Service Worker 提供可安装、可离线浏览的 PWA 体验，不引入额外构建依赖，也不改变现有 SSR / 部署结构。

## 文件与职责

- `src/components/pwa/web-manifest.ts`：Manifest 唯一定义源（应用名称、独立窗口显示模式 `standalone`、主题色、图标与快捷入口）。
- `src/routes/manifest[.]webmanifest.ts`：以 `application/manifest+json` 返回 manifest，避免静态托管把 `.webmanifest` 当作二进制流。
- `public/icons/`：本地图标（192、512、512 maskable、apple-touch-icon），由根目录 `sharp` 生成，不依赖 ImageKit CDN。
- `public/sw.js`：Service Worker，负责缓存与离线回退。
- `src/components/pwa/pwa-utils.ts`：纯工具函数（iOS 设备识别、standalone 判断、PWA 常量）。
- `src/components/pwa/pwa-context.tsx`：`PwaProvider` 管理 Service Worker 注册、`beforeinstallprompt`、安装状态与离线状态，并渲染离线提示。
- `src/components/pwa/PwaInstallButton.tsx`：Header 安装入口；Chromium 系浏览器触发原生安装弹窗，iOS 弹出「添加到主屏幕」步骤引导。
- `src/routes/__root.tsx`：输出 manifest、`theme-color`、`apple-mobile-web-app-*` meta 与 `apple-touch-icon`。

## 缓存策略

缓存名统一使用 `dam-` 前缀与版本号（`CACHE_VERSION`），激活时自动清理旧版本缓存：

- **Shell（`dam-shell-vN`）**：安装时预缓存 `/`、manifest、图标，并解析 `/` HTML 中引用的 `/assets/`、`/icons/` 静态资源写入 Assets 缓存，保证首次访问后即可离线打开；manifest 读取采用 stale-while-revalidate。
- **Pages（`dam-pages-vN`）**：导航请求网络优先（network-first），成功响应写回缓存（最多 40 条）；离线时优先返回匹配页面，根路径回退到预缓存 `/`，其他未缓存路由返回内置离线 HTML（避免用首页 HTML 冒充子路由导致 hydration 不一致）。
- **Assets（`dam-assets-vN`）**：同源静态资源（`/_build/`、`/assets/`、`/icons/`、带静态后缀的请求）cache-first（最多 80 条）；跨域字体 / 样式 stale-while-revalidate。
- **Images（`dam-images-vN`）**：跨域图片（ImageKit 等）cache-first（最多 120 条）。
- `GET /api/*`、`/mcp*`、`/collab*` 与非 GET 请求不拦截，保证认证、MCP 与协同编辑始终走网络。
- 缓存写入校验 `response.ok` 或 opaque 响应，避免把错误响应固化在缓存中。

## 更新与注册

- Service Worker 只在生产环境注册（`import.meta.env.PROD`），开发环境避免缓存干扰热更新；`updateViaCache: "none"` 确保脚本不被浏览器 HTTP 缓存。
- 检测到新 worker 安装完成后发送 `SKIP_WAITING` 立即接管；若页面之前已有 controller，触发一次 `controllerchange` 刷新以加载新版本。
- 升级缓存策略时同步修改 `public/sw.js` 中的 `CACHE_VERSION`。

## 验证

```bash
pnpm build
pnpm preview --port 4173
```

1. 打开 `http://localhost:4173`，在 DevTools → Application → Manifest 确认名称、图标与 standalone 正常解析。
2. 在 Application → Service Workers 确认 `sw.js` 已激活；Network 切 Offline 后刷新应展示缓存页面或离线页。
3. 桌面 Chrome / Edge 地址栏出现安装入口，或点击 Header 下载图标触发安装弹窗；iOS Safari 点击 Header 下载图标查看「添加到主屏幕」引导。
4. 安装后从桌面 / 主屏幕打开，应以独立窗口显示且不出现浏览器地址栏。

## 修改图标

图标源文件由 SVG 渲染而来，如需替换可直接用 `sharp` 重新生成同名文件到 `public/icons/`：

| 文件                    | 尺寸    | 用途                      |
| ----------------------- | ------- | ------------------------- |
| `icon-192.png`          | 192×192 | Android / Chrome 安装图标 |
| `icon-512.png`          | 512×512 | 启动屏与安装弹窗大图标    |
| `icon-512-maskable.png` | 512×512 | 自适应图标（含安全留白）  |
| `apple-touch-icon.png`  | 180×180 | iOS 主屏幕图标            |
