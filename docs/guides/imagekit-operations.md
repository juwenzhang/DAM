# ImageKit 目录设计与操作指导

配合 `docs/architecture/blog-storage-migration.md` 使用：本文约定 ImageKit 的**存储目录 / 命名 / 元数据**，以及在控制台与代码中的**日常操作步骤**。ImageKit 已配置完成，博客内容与站点 public 资源均已迁移到 `dam-*` 目录，仓库内不再保留 `src/data/posts`、`public/` 的本地副本。

## 1. 控制台一次性初始化

1. 注册 / 登录 [ImageKit](https://imagekit.io/) → 创建 Media Library，记下 **URL endpoint**（`https://ik.imagekit.io/<your-id>`）。
2. **Developer Options** 复制 `Public key`、`Private key`、`URL endpoint`，写入 `.env.local`：
   ```bash
   IMAGEKIT_PUBLIC_KEY=public_xxx
   IMAGEKIT_PRIVATE_KEY=private_xxx
   IMAGEKIT_URL_ENDPOINT=https://ik.imagekit.io/xxx
   ```
   线上在 Vercel → Settings → Environment Variables 填同样三项；`Private key` 只放服务端。
3. **Custom Metadata Fields**（媒体库设置中）先定义字段，之后 SDK 上传才能写入 `customMetadata`：
   | 字段名        | 类型 | 示例                                             | 用途                 |
   | ------------- | ---- | ------------------------------------------------ | -------------------- |
   | `title`       | Text | `MCP 工具协议怎么设计`                           | 文章 / 图片标题      |
   | `author`      | Text | `luhanxin`                                       | 作者                 |
   | `category`    | Text | `post` / `cover` / `project` / `logo` / `avatar` | 分类                 |
   | `slug`        | Text | `mcp-tool-protocol-design-star`                  | 关联文章 slug        |
   | `version`     | Text | `20261220T101530Z`                               | 版本号，与数据库一致 |
   | `projectId`   | Text | `dam`                                            | 作品集项目 ID        |
   | `company`     | Text | `bytedance`                                      | 经历公司标识         |
   | `contentHash` | Text | `sha256:...`                                     | 内容校验             |
4. 可选：在 Media Library 中先建好顶层文件夹，便于浏览；实际上传时指定 `folder` 会自动创建。

## 2. ImageKit 需要创建的东西

在控制台（Media Library）中需要准备 4 类东西：

1. **Media Library**：创建后得到 `IMAGEKIT_URL_ENDPOINT`。
2. **API 密钥**：Developer Options 中的 `Public key`、`Private key`。
3. **Custom Metadata Fields**：见第 1 节表格（先建字段，API 才能写入）。
4. **顶层目录（统一 `dam-` 前缀）**：在 Media Library 中依次创建以下 8 个文件夹（也可由首次上传自动创建，建议手动先建好）：

| 目录                   | 用途                                      |
| ---------------------- | ----------------------------------------- |
| `dam-posts`            | 博客 Markdown 原始文件（`.md`）           |
| `dam-blog-covers`      | 博客封面图（1200×630）                    |
| `dam-blog-content`     | 博客正文内嵌图片                          |
| `dam-site`             | 站点素材（头像、默认 OG、背景、站点图标） |
| `dam-projects`         | 作品集项目截图 / 演示图                   |
| `dam-photos`           | 照片墙图片（最长边 2200，WebP）           |
| `dam-experience-logos` | 工作 / 实习经历公司 Logo                  |
| `dam-decor`            | 页面装饰素材（花瓣、纹理等）              |

> 所有资源（无论手动上传还是脚本上传）都放进上述 `dam-*` 目录，不在根目录散落文件，便于按项目整体备份、清理与权限观察。
>
> **注意：这些目录不需要写入环境变量。** `.env.local` / Vercel 里 ImageKit 只配 3 个连接变量（`IMAGEKIT_PUBLIC_KEY`、`IMAGEKIT_PRIVATE_KEY`、`IMAGEKIT_URL_ENDPOINT`）；目录名是代码常量与数据库路径字段（如 `dam-posts/<slug>/<version>.md`），由 `src/modules/media/domain/imagekit-paths.ts` 统一管理。手动创建目录只是为了让媒体库结构清晰，上传 API 也会按 `folder` 参数自动创建。

## 3. 目录结构设计

```text
/                                  （ImageKit 根，对应 URL endpoint）
├─ dam-posts/                      Markdown 原始文件（非图片，不做图片变换）
│  └─ <slug>/
│     └─ <version>.md              不可变版本文件，如 20261220T101530Z.md
│                                  例：dam-posts/mcp-tool-protocol-design-star/20261220T101530Z.md
├─ dam-blog-covers/
│  └─ <slug>/
│     └─ <version>.webp            文章封面 1200×630（发布时自动生成）
├─ dam-blog-content/
│  └─ <slug>/
│     └─ <name>-<hash8>.webp       正文内嵌图片 / 视频封面等
├─ dam-site/
│  ├─ avatar.webp                  站点头像
│  ├─ og.webp                      默认分享图 1200×630
│  ├─ bg/                          背景图（bg1.webp / bg2.webp ...）
│  └─ icons/                       社交 / 站点图标
├─ dam-projects/
│  └─ <projectId>/
│     └─ <name>-<hash8>.webp       项目截图 / 演示图
├─ dam-photos/
│  └─ <photoId>/
│     └─ <version>.webp            照片墙图片（单张照片或照片集成员，按内容哈希命名；元数据在 photo_sets / photo_wall_items）
├─ dam-experience-logos/
│  └─ <company>-<hash8>.webp       公司 Logo
└─ dam-decor/
   └─ <name>-<hash8>.webp          装饰素材（花瓣等）
```

命名规则：

- 顶层目录统一 `dam-` 前缀；子路径全部小写 kebab-case，只用 `[a-z0-9-]`，**不要中文、空格、大写**。
- 文章相关路径带 `<slug>/<version>`；图片类带短哈希或版本后缀，避免覆盖同名文件的 CDN 缓存问题。
- 版本号建议 UTC 紧凑时间 `YYYYMMDDTHHMMSSZ`（与 PG `post_versions.version` 同值），或内容哈希前 8 位。
- 路径**大小写敏感**，数据库中的 `markdown_path` / `cover_image_path` 存**不带前导斜杠**的相对路径（如 `dam-posts/<slug>/<version>.md`、`dam-blog-covers/<slug>/<version>.webp`）。

为什么 `.md` 用版本化路径：

- ImageKit 是 CDN，同路径覆盖容易读到旧缓存；不可变路径天然免缓存失效。
- 保留旧版本可回滚；数据库只需切换指针。
- 每篇 `.md` 通常只有几 KB，存储成本可忽略。

## 4. 元数据（tags / customMetadata）约定

| 资源类型     | folder                      | tags                                           | customMetadata 关键字段                                                 |
| ------------ | --------------------------- | ---------------------------------------------- | ----------------------------------------------------------------------- |
| 文章原始文件 | `/dam-posts/<slug>`         | `post`、`<slug>`、`published`（或 `archived`） | `title`、`author`、`category: "post"`、`slug`、`version`、`contentHash` |
| 封面         | `/dam-blog-covers/<slug>`   | `cover`、`<slug>`                              | `title`、`category: "cover"`、`slug`、`version`                         |
| 正文图片     | `/dam-blog-content/<slug>`  | `content`、`<slug>`                            | `category: "content"`、`slug`                                           |
| 项目截图     | `/dam-projects/<projectId>` | `project`、`<projectId>`                       | `category: "project"`、`projectId`                                      |
| 照片墙图片   | `/dam-photos/<photoId>`     | `photo-wall`                                   | 不写入（元数据存 PostgreSQL `photo_wall_items` / `photo_sets`）         |
| 公司 Logo    | `/dam-experience-logos`     | `logo`、`<company>`                            | `category: "logo"`、`company`                                           |
| 站点素材     | `/dam-site/...`             | `site`                                         | `category: "site"`                                                      |
| 装饰素材     | `/dam-decor`                | `decor`                                        | `category: "decor"`                                                     |

## 5. 封面图自动生成设计（发布时服务端复用）

目标：**写完文章只写 Markdown，不需要自己找封面素材**。发布时服务端根据标题 / 摘要 / 标签自动生成封面图、压缩为 WebP 并上传到 `dam-blog-covers/<slug>/<version>.webp`。

### 5.1 复用现有生成能力

现有 `scripts/generate-blog-covers.mjs` 已使用 imglink.ai 生成 + sharp 压缩。将其中的核心逻辑抽成共享模块 `src/modules/media/infrastructure/cover.server.ts`（仅服务端 / Node 使用）：

```ts
// 设计接口示意
export interface GenerateCoverInput {
  slug: string;
  title: string;
  description: string;
  tags: string[];
  prompt?: string; // frontmatter 可选 coverPrompt，覆盖自动拼装的提示词
  version: string; // 与文章版本一致，作为 ImageKit 文件名
  force?: boolean; // 已有封面时是否强制重新生成
}

export interface GenerateCoverResult {
  path: string; // dam-blog-covers/<slug>/<version>.webp
  source: "imglink" | "fallback";
  promptHash: string;
}
```

职责：

1. **提示词拼装**：`coverPrompt` 优先；否则由 `title + description + tags` 生成主题描述，再拼接全站统一风格后缀（沿用现有「手绘工程手账 / 深胡桃木桌面 / 樱花粉点缀 / 无文字 no text / 宽幅 banner」风格），保证所有封面视觉一致。
2. **生成**：调用 imglink.ai（`width=1200,height=630,version=1,model=nano-banana-2`，`IMGLINK_API_KEY` 从服务端环境变量读取），设置超时（如 45s）与最多 1 次重试。
3. **压缩**：`sharp(buffer).resize(1200, 630, { fit: "cover" }).webp({ quality: 82 }).toBuffer()`。
4. **失败降级**：imglink 超时 / 限流 / 未配置 key 时，不阻塞发布——使用本地 fallback 封面（默认分享图 `dam-site/og.webp` 或本地纯图形渐变封面；**不要依赖服务器中文字体**做文字渲染，Serverless 环境通常缺 CJK 字体）。
5. **上传**：用 ImageKit 服务端 SDK 上传到 `/dam-blog-covers/<slug>`，文件名 `<version>.webp`，`useUniqueFileName: false`，写 tags `["cover", slug]` 与 customMetadata（`title`、`category: "cover"`、`slug`、`version`）。
6. **防重复**：按 `slug + promptHash` 判断已有封面；文章更新但标题未变时默认复用旧封面，`--force-cover` 或 `coverPrompt` 变化时才重新生成，节省 imglink 额度。
7. **Redis 共享缓存**：`generateViaImglink()` 以 `cover:imglink:v1:<sha256(model|width|height|version|prompt)>` 缓存压缩后的 WebP Buffer（TTL 默认 7 天，`COVER_CACHE_TTL_SECONDS` 可调，单条上限 1MB）；博客与作品集封面共用。命中时跳过外部请求；上游 429 写入 `cover:imglink:cooldown:v1`（60s）冷却；只缓存成功结果，Redis 读写失败静默降级，不缓存本地 fallback；日志只记录 key 前缀与字节数，不打印含 key 的完整请求 URL。

### 5.2 写作侧约定（frontmatter）

```yaml
---
slug: my-new-post
title: 文章标题
description: 文章摘要
date: 2026-12-21
tags: [tanstack-start, mcp]
coverImage: "" # 留空 = 发布时自动生成；也可填已有 ImageKit 路径 / 本地路径
# coverPrompt: 可选，追加/覆盖默认提示词（例如指定画面元素）
---
```

- `coverImage` 留空即可，发布脚本会生成并写回数据库 / 返回 URL，**无需手动找图**。
- 如已有满意图片，把 `coverImage` 填为本地路径或 ImageKit 路径，发布脚本只负责上传 / 登记，不重新生成。

### 5.3 调用入口（同一套核心，多处复用）

| 入口                                       | 说明                                                                                                                      |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------- |
| `pnpm blog:publish <file.md>`              | 发布脚本：上传 `.md` → **自动生成封面并上传** → 写 PG / Redis / Mongo                                                     |
| `pnpm blog:cover <slug> [--force]`         | 单独重新生成 / 更换某篇文章封面                                                                                           |
| `scripts/generate-blog-covers.mjs`（重构） | 只保留批量预生成 / 本地调试，内部调用同一 `cover.ts`                                                                      |
| 未来管理端 Server Function `publishPost`   | 复用 `generateCover()`；注意 Vercel 函数执行时长，建议设置 `maxDuration` 或先生成 fallback 立即返回，后台重试生成正式封面 |

读取侧：`coverImage` 统一由 `imagekitUrl(path, transforms)` 生成 URL（列表 / 详情 / og:image 使用不同变换），不把变换参数写进数据库字段。

## 6. 日常操作

### 6.1 临时素材：控制台手动上传

适合头像、Logo、临时截图：

1. Media Library → **Upload** → 选择文件。
2. 填写目标路径（如 `/dam-experience-logos`）与文件名（如 `bytedance-a1b2c3d4.webp`）。
3. 在文件信息面板补齐 tags 与 customMetadata。
4. 复制文件路径，记录到代码数据（如 `companyLogo`）或数据库 `media_assets`。
5. 注意：控制台手动上传可能按设置追加唯一后缀，若需固定文件名请在 Upload 对话框关闭 unique filename 或改用 SDK 上传。

### 6.2 文章发布上传（迁移后由脚本完成）

计划脚本 `scripts/publish-blog.ts`（`pnpm blog:publish <file.md>`）自动执行：

1. 解析并校验 frontmatter（`slug`、`title`、`description`、`date`、`tags`、`coverImage`，可选 `titleEn`、`descriptionEn`）。
2. 计算 `contentHash = sha256(源文件)` 与 `version`。
3. 用服务端 SDK 上传 `.md` 到 `/dam-posts/<slug>`，文件名 `<version>.md`，`useUniqueFileName: false`（路径本身唯一），写入 tags / customMetadata。
4. **封面自动生成**（frontmatter `coverImage` 为空时）：`cover.ts` 调 imglink.ai → sharp 1200×630 WebP → 上传到 `/dam-blog-covers/<slug>`，文件名 `<version>.webp`；生成失败走本地 fallback，不阻塞发布。
5. 如正文引用本地图片，一并上传到 `/dam-blog-content/<slug>` 并把 Markdown 中的本地路径替换为 ImageKit URL（或在上传前直接写 ImageKit URL）。
6. 写 PostgreSQL（见迁移设计）、递增 Redis 版本、同步 MongoDB 快照。

上传前自检：

- [ ] slug 只含小写字母、数字、连字符
- [ ] `date` 为 `YYYY-MM-DD`
- [ ] 封面 1200×630 WebP，体积尽量 < 300KB
- [ ] 草稿不执行发布上传（或仅上传到私有区域）
- [ ] `.md` 内不包含真实密钥 / 隐私信息（CDN 公开可读）

### 6.3 读取 `.md`（服务端）

```ts
const url = `${process.env.IMAGEKIT_URL_ENDPOINT}/${markdownPath}`;
const response = await fetch(url, { headers: { Accept: "text/markdown, text/plain, */*" } });
if (!response.ok) throw new Error(`ImageKit fetch failed: ${response.status}`);
const source = await response.text();
```

- `markdownPath` 来自 PG（不含前导 `/`）。
- 原始文件不做图片变换，直接按路径访问。
- 若未来需要私有文件，改用 SDK 生成签名 URL（短有效期），不要把私有文件放到公开 `dam-posts/` 路径。

### 6.4 图片 URL 与变换参数

基础格式：`<urlEndpoint>/<path>?tr=<transforms>`；多个变换用逗号分隔。

| 场景           | 变换参数                                        | 说明                                       |
| -------------- | ----------------------------------------------- | ------------------------------------------ |
| 列表封面缩略图 | `?tr=w-600,h-315,c-maintain_ratio,f-webp,q-80`  | 2:1 / 16:9 卡片                            |
| 详情页头图     | `?tr=w-1200,h-630,c-maintain_ratio,f-webp,q-82` | OG / 头图同规格                            |
| OG 分享图      | `?tr=w-1200,h-630,c-maintain_ratio,f-jpg,q-80`  | 部分社交平台对 WebP 支持一般，可按需转 jpg |
| 正文大图       | `?tr=w-1200,f-webp,q-85`                        | 保持比例，限制宽度                         |
| 头像           | `?tr=w-128,h-128,c-at_max,f-webp,q-80`          | 正方形裁切可加 `c-maintain_ratio` + 宽高   |
| 公司 Logo      | `?tr=h-64,f-webp,q-85`                          | 固定高度                                   |
| 高清屏         | 追加 `dpr-2`                                    | 与 `w-` 配合                               |

注意：`coverImage` 若需要在 `og:image` / JSON-LD 中使用，必须是**不带变换参数**或明确尺寸的绝对 URL；建议统一存 ImageKit 原始路径，展示层按场景拼 URL。

### 6.5 更新与回滚

- **更新文章**：生成新 `version` → 上传新 `.md` 与封面到新路径 → PG 新增 `post_versions` 并切换当前指针 → Redis `INCR blog:version` → 更新 Mongo。
- **回滚**：PG 当前版本指针切回旧 `post_versions` → 同样递增 Redis 版本并同步 Mongo；ImageKit 旧文件无需改动。
- **清理**：确认不再需要回滚后，服务端调用 ImageKit Delete API（`deleteFile(fileId)`）删除旧版本文件与对应 `media_assets` 记录。
- **不要**直接删除线上正在使用的文件；先切数据库指针。

### 6.6 缓存注意事项

- 优先使用版本化路径（本设计默认），不需手动刷 CDN。
- 若确需覆盖同一路径（如 `dam-site/avatar.webp`），上传后在访问 URL 加 `?v=<更新时间戳>`，并通知前端 / Server Function 更新版本参数；不要依赖 CDN 自动过期。

### 6.7 迁移现有资源（一次性）

现有仓库资源对应上传位置：

| 本地文件                             | ImageKit 目标路径                                                                                                        |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `src/data/posts/<slug>.md`           | `dam-posts/<slug>/<version>.md`（本地已删除，PostgreSQL + ImageKit 为唯一来源）                                          |
| `public/blog-covers/<slug>.webp`     | `dam-blog-covers/legacy/<slug>.webp`（旧封面已归档；新文章封面发布时自动生成到 `dam-blog-covers/<slug>/<version>.webp`） |
| `public/avatar.webp`                 | `dam-site/avatar.webp`（本地已删除，代码引用 CDN）                                                                       |
| `public/og.webp`                     | `dam-site/og.webp`（本地已删除，代码引用 CDN）                                                                           |
| `public/bg*.webp`                    | `dam-site/bg/bg*.webp`（本地已删除，代码引用 CDN）                                                                       |
| `public/company-logos/<company>.svg` | `dam-experience-logos/<company>.svg`（本地已删除，经历数据引用 CDN）                                                     |
| `public/icons/*.svg`                 | `dam-site/icons/*.svg`（本地已删除，代码引用 CDN）                                                                       |
| `public/material-icons/*`            | `dam-projects/material-icons/*`（已上传；页面与图标组件引用 ImageKit）                                                   |

说明：数据库与缓存只保存 ImageKit 相对路径（如 `dam-blog-covers/<slug>/<version>.webp`），由 `imagekitUrl(path, transforms)` 统一生成完整 URL；`public/` 与 `src/data/posts/` 的本地副本已删除，站点运行时不再读取本地静态资源文件。

## 7. 验证方法

```bash
# 1. 原始 Markdown 可读
curl -s -o /dev/null -w "%{http_code} %{content_type}\n" \
  "$IMAGEKIT_URL_ENDPOINT/dam-posts/<slug>/<version>.md"

# 2. 封面可读且变换生效
curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download}\n" \
  "$IMAGEKIT_URL_ENDPOINT/dam-blog-covers/<slug>/<version>.webp?tr=w-600,f-webp,q-80"

# 3. 不存在路径应为 404
curl -s -o /dev/null -w "%{http_code}\n" \
  "$IMAGEKIT_URL_ENDPOINT/dam-posts/not-exist/x.md"
```

浏览器打开封面 URL 确认画面正常；在 Media Library 中确认 tags / customMetadata 已写入。

## 8. 安全清单

- [ ] `IMAGEKIT_PRIVATE_KEY` 只在服务端 .env / Vercel 环境变量中，禁止 `VITE_` 前缀、禁止进 git
- [ ] 上传 / 删除接口必须鉴权（管理员登录，后续接 GitHub 登录），并限制 folder 白名单
- [ ] 服务端校验 MIME、扩展名、大小；拒绝可执行文件
- [ ] 草稿不入公开 `dam-posts/` 路径；需要托管草稿时用私有文件 + 签名 URL
- [ ] 定期在 Media Library 核对资源与 `media_assets` 表，清理无用文件
- [ ] 密钥轮换时同步更新本地与 Vercel 并重新部署

## 9. 常见问题排查

| 现象                       | 可能原因                                | 处理                                                              |
| -------------------------- | --------------------------------------- | ----------------------------------------------------------------- |
| 上传 401 / 403             | 私钥错误、签名过期或环境变量未重启加载  | 核对 `IMAGEKIT_PRIVATE_KEY`；重启 `pnpm dev`；重新生成签名参数    |
| 上传成功但文件名带随机后缀 | `useUniqueFileName` 默认为 `true`       | 显式传 `useUniqueFileName: false`，或用版本化文件名               |
| `customMetadata` 写入失败  | 控制台未定义对应字段或类型不符          | 先在 Custom Metadata Fields 建好字段（见第 1 节）                 |
| 访问 404                   | 路径大小写 / 前导斜杠 / folder 拼接错误 | 用 Media Library 查看实际路径；代码中 `filePath` 统一不带前导 `/` |
| 更新后仍看到旧内容         | 覆盖了同一路径且 CDN 缓存未过期         | 改为版本化路径；或加 `?v=` 版本参数                               |
| 图片加载慢 / 过大          | 未带变换参数直接加载原图                | 统一走 `tr=` 参数按场景压缩为 WebP                                |
| Vercel 线上报密钥缺失      | 仅配了本地 .env.local                   | Vercel → Settings → Environment Variables 配置三项并 Redeploy     |
