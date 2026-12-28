# @dam/media

DAM 的媒体能力包：封装 ImageKit 读写、封面生成与按 Actor 权限上传媒体的用例。

## 目录

```text
src/
├─ imagekit.server.ts        ImageKit SDK 封装：上传 / 读取文本 / 列举 / 删除，路径经 @dam/domain 规范化
├─ cover.server.ts           博客与作品集封面：提示词构造、AI 生成与回退渲染、Redis 缓存（sharp 处理）
└─ media.service.server.ts   按 Actor 权限上传媒体、校验目录 / 大小并登记 PostgreSQL media_assets
```

## 依赖与边界

- 依赖 `@dam/contracts`、`@dam/domain`、`@dam/server-kit`（Prisma / Redis）、`@imagekit/nodejs` 与 `sharp`。
- 不引用应用层源码（禁止 `#/` / `@/`）；应用层通过 `@dam/media/media.service.server`、`@dam/media/imagekit.server`、`@dam/media/cover.server` 引用。
- 图片目录常量与 CDN 变换约定在 `@dam/domain/media/imagekit-paths`，本包只负责 IO 与生成逻辑。

## 使用

```ts
import { uploadMediaForActor } from "@dam/media/media.service.server";
import { uploadToImageKit, deleteImageKitFiles } from "@dam/media/imagekit.server";
import { generateCoverBuffer } from "@dam/media/cover.server";
```

## 环境变量

- `IMAGEKIT_PUBLIC_KEY`、`IMAGEKIT_PRIVATE_KEY`、`IMAGEKIT_URL_ENDPOINT`（缺失时按各调用方降级 / mock，不阻塞页面）。
- 封面 AI 生成依赖 imglink 相关配置（见 `docs/guides/imagekit-operations.md`），失败时回退本地渲染。

## 验证

```bash
pnpm exec tsc --noEmit
pnpm test
pnpm check
```
