# 文件上传选型与 ImageKit 学习指南

> 存储目录规范、控制台初始化与日常上传 / 回滚操作见 `docs/guides/imagekit-operations.md`；博客迁移到云存储的整体设计见 `docs/architecture/blog-storage-migration.md`。

## 1. 选型结论：ImageKit（与 Cloudinary 对比）

**结论：本项目选择 ImageKit。**

| 维度                  | ImageKit                                                                                                                                          | Cloudinary                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| 与现有架构的契合度    | ✅ `CLAUDE.md`、`.env.example`、`content-workflow.md`、`visual-assets.md` 已按 ImageKit 设计（posts 目录、`posts-index.json`、Logo / 封面走 CDN） | 需要改动环境变量、架构文档、发布流程与后续封装   |
| 图片变换              | URL 参数即可完成缩放、裁剪、格式（WebP / AVIF）、质量、DPR                                                                                        | 同样很强，变换参数体系类似                       |
| 原始文件（`.md`）存储 | 支持非图片原始文件存储 + CDN 分发，适合博客 `.md`                                                                                                 | 支持 raw 资源，但 Cloudinary 更偏图片 / 视频托管 |
| 媒体库 / DAM          | 支持 folder、tags、customMetadata（title / author / category / projectId / company）                                                              | 支持，且有更强的 AI 标注 / 资产治理              |
| 上传方式              | 服务端 SDK 上传 + 客户端直传（服务端签发临时凭证）                                                                                                | 服务端 SDK + 上传 Widget（开箱更丰富）           |
| 成本                  | 有免费额度，个人项目足够（以官网为准）                                                                                                            | 也有免费额度（credits 制，以官网为准）           |

Cloudinary 本身不差，视频处理和上传 Widget 甚至更成熟；但本项目已经以 ImageKit 为唯一 DAM 做了架构约束与文档约定，且当前核心需求是「图片 CDN 变换 + Markdown 原始文件存储」，ImageKit 完全覆盖，**没有必要引入两套 CDN，也不值得为此推翻既有文档**。

> 如果未来出现大量视频转码 / AI 资产治理需求，再单独评估 Cloudinary，不影响当前 ImageKit 方案。

## 2. 开通与密钥配置

1. 注册并登录 [ImageKit](https://imagekit.io/)，在控制台创建 Media Library（记下 **URL endpoint**，形如 `https://ik.imagekit.io/<your-id>`）。
2. 进入 **Developer Options**，复制：
   - `Public key`
   - `Private key`（仅服务端，**绝不能**下发到浏览器或加 `VITE_` 前缀）
   - `URL endpoint`
3. 写入本地 `.env.local`：
   ```bash
   IMAGEKIT_PUBLIC_KEY=public_xxx
   IMAGEKIT_PRIVATE_KEY=private_xxx
   IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/xxx
   ```
4. 线上在 Vercel → Settings → Environment Variables 填写同名三项（Production / Preview 按需），保存后 Redeploy。
5. 重启 `pnpm dev` 使环境变量生效。

## 3. 核心概念

- **URL endpoint**：所有 CDN 文件的前缀。文件 `posts/foo.md` 的访问地址为 `<urlEndpoint>/posts/foo.md`。
- **folder**：媒体库内的目录，如 `/posts`、`/projects`、`/experience/logos`、`/covers`。
- **fileName**：文件名。`useUniqueFileName: false` 时同名文件会覆盖（配合版本参数刷新缓存）；`true` 时自动追加随机后缀（不覆盖）。
- **tags / customMetadata**：检索与 DAM 元数据，与 `CLAUDE.md` 约定一致（title、author、category、projectId、company）。
- **变换参数**：在图片 URL 后加 `?tr=...`，例如：
  ```text
  <urlEndpoint>/projects/dam.webp?tr=w-800,h-450,c-maintain_ratio,f-webp,q-80
  ```
  常见参数：`w-` 宽、`h-` 高、`c-at_max` / `c-maintain_ratio` 裁剪策略、`f-webp` / `f-avif` 格式、`q-` 质量、`dpr-2` 高清屏。
- **原始文件**：`.md` 等非图片文件可正常存储、通过 CDN 访问，但不支持图片变换参数；访问时注意缓存版本。

## 4. 两种上传方式

### 方式 A：服务端上传（推荐用于本站管理操作）

浏览器把文件提交到 **Server Function**，再由服务端用 `IMAGEKIT_PRIVATE_KEY` 上传。私钥不出服务器，可同时做鉴权、类型 / 大小校验、写索引。

```ts
// 示例：src/modules/media/infrastructure/imagekit.server.ts（伪代码，接入时按项目结构落地）
import { createServerFn } from "@tanstack/react-start";

export const uploadProjectImage = createServerFn({ method: "POST" }).handler(async ({ data }) => {
  // data: FormData（file、folder、title、category 等）
  // 1. 校验登录态 / 管理员权限（后续接入 GitHub 登录）
  // 2. 校验 MIME 与大小
  // 3. 调 ImageKit Node SDK 上传
  // 4. 返回 fileId / url / filePath
});
```

ImageKit Node SDK 上传字段（`imagekit` 包）：

```ts
import ImageKit from "imagekit";

const imagekit = new ImageKit({
  publicKey: process.env.IMAGEKIT_PUBLIC_KEY!,
  privateKey: process.env.IMAGEKIT_PRIVATE_KEY!,
  urlEndpoint: process.env.IMAGEKIT_URL_ENDPOINT!,
});

const result = await imagekit.upload({
  file: buffer.toString("base64"), // 或 Buffer / base64 / 远程 URL
  fileName: "dam.webp",
  folder: "/projects",
  tags: ["project", "dam"],
  customMetadata: { title: "DAM", category: "project", projectId: "dam" },
  useUniqueFileName: false,
  overwrite: true, // 以实际安装版本的 SDK 字段为准
});
```

> 安装依赖：`pnpm add imagekit`（接入时执行；目前尚未安装）。

### 方式 B：客户端直传（大文件 / 减轻服务器带宽）

服务端不转发文件本体，只签发一次性上传凭证，浏览器直接上传到 ImageKit：

1. 服务端生成鉴权参数（`token` 任意随机串，`expire` 为 Unix 秒级过期时间，`signature = HMAC-SHA1(token + expire, privateKey)` 的十六进制）：
   ```ts
   import { createHmac, randomUUID } from "node:crypto";

   function getUploadAuthParams() {
     const token = randomUUID();
     const expire = Math.floor(Date.now() / 1000) + 2400; // 40 分钟有效
     const signature = createHmac("sha1", process.env.IMAGEKIT_PRIVATE_KEY!)
       .update(token + expire)
       .digest("hex");
     return { token, expire, signature, publicKey: process.env.IMAGEKIT_PUBLIC_KEY! };
   }
   ```
   （SDK 也提供生成鉴权参数的方法，接入时以安装版本为准。）
2. 浏览器拿到参数后，以 `multipart/form-data` POST 到：
   ```text
   https://upload.imagekit.io/api/v1/files/upload
   ```
   字段包含 `file`、`fileName`、`folder`、`tags`、`customMetadata`、`publicKey`、`token`、`expire`、`signature`（也可直接用 ImageKit 客户端 SDK / 上传组件）。
3. 优点：不占用 Server Function 请求时长与内存；缺点：需要严防签发接口被滥用（先鉴权 + 限制 folder / 类型 / 频率）。

本站常规场景（Logo、项目截图、封面、`.md` 文章）优先用**方式 A**，逻辑集中、易校验。

## 5. 博客 `.md` 与 `posts-index.json` 约定

对应 `CLAUDE.md` 与 `docs/guides/content-workflow.md`：

1. 上传 `.md` 到 ImageKit 的 `posts` 目录（`folder: "/posts"`），原始文件保留 frontmatter。
2. 更新 `posts-index.json`：slug、title、description、date、tags、coverImage、filePath。
3. 列表页读索引；详情页按 slug 从 ImageKit 拉 `.md`，服务端解析 frontmatter 与 Markdown 并 sanitize。
4. **缓存刷新**：覆盖同名文件后，读取时带版本参数（如 `?v=<updatedAt 时间戳>`）或更新索引中的版本字段，避免 CDN / 浏览器读到旧内容。
5. **草稿**：不得放公开路径（如 `posts/drafts` 也不应可公开访问）；草稿留本地或使用私有文件 + 签名 URL（SDK `url()` 开启 signed / expires 生成临时地址）。

## 6. 安全与性能清单

- [ ] `IMAGEKIT_PRIVATE_KEY` 只在服务端读取，禁止 `VITE_` 前缀、禁止出现在任何客户端 bundle
- [ ] 上传接口先校验权限（管理操作需登录 + 角色校验；接入 GitHub 登录后补全）
- [ ] 服务端校验文件类型与大小，限制上传 folder（防任意路径覆盖）
- [ ] 断开 / 删除文件用服务端 `deleteFile(fileId)`，同样需要鉴权
- [ ] 同一文件名覆盖上传时，展示 URL 带版本参数或重新生成 URL，处理 CDN 缓存
- [ ] 密钥缺失时降级（上传入口提示未配置 / 返回空状态），不阻塞开发与页面渲染
- [ ] 上传失败、超时要有明确错误提示，不整页崩溃

## 7. 项目内落地路线（学习后实践顺序）

1. 在 ImageKit 控制台拿到三项密钥并填入 `.env.local`（当前三项为空）。
2. `pnpm add imagekit`（安装 Node SDK），新增 `src/modules/media/infrastructure/imagekit.server.ts` 统一封装：
   - 单例客户端、环境变量读取与缺失判断
   - `uploadFile` / `deleteFile` / `buildUrl(path, transforms)` / `getUploadAuthParams`
3. 新增 Server Function（上传 / 删除 / 列表），加鉴权与校验。
4. 从静态数据迁移起步：经历页 `companyLogo` → 作品集截图 → 博客封面（`coverImage`）→ 装饰素材（见 `docs/guides/visual-assets.md`）。
5. 最后接入 `.md` 上传与 `posts-index.json` 更新流程，保持现有 Server Function 接口不变。
