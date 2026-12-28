# @dam/domain

DAM 的纯领域包：不含框架、IO 与第三方运行时依赖，承载业务规则、类型与共享路径约定。

## 目录

```text
src/
├─ blog/          post.ts（PostMeta / Post / TocItem、BLOG_CACHE_SCHEMA、双语回退）、preview.ts（访客预览切分）
├─ experience/    experience.ts（经历类型、分类、日期 / 本地化纯函数）
├─ media/         imagekit-paths.ts（ImageKit 目录常量、路径规范化与 CDN URL 生成）
├─ photos/        photo.ts（照片墙类型、布局 / 标签 / 照片集上限 9 张）
├─ projects/      project.ts（ProjectSeed / ProjectStar / ProjectStatus）
└─ site/          profile.ts（SiteProfileData / TechLogo）、about.ts（关于页双语内容类型）
```

## 使用

```ts
import { imagekitUrl, IMAGEKIT_DIRS } from "@dam/domain/media/imagekit-paths";
import { PHOTO_SET_MAX_ITEMS } from "@dam/domain/photos/photo";
import type { PostMeta } from "@dam/domain/blog/post";
```

`imagekit-paths` 会读取 `IMAGEKIT_URL_ENDPOINT` / `VITE_IMAGEKIT_URL_ENDPOINT` 并回退默认端点，其余领域模块保持纯函数 / 纯类型。

## 分层约束

- 不允许任何第三方包、Node 内置模块、React 或应用路径（`#/` / `@/`），包内只能相对引用。
- 约束由 `pnpm check` 中的 `scripts/check-architecture.mjs` 强制校验。
- 跨包依赖方向：`@dam/contracts` → `@dam/domain`、`@dam/server-kit` → `@dam/contracts`、`@dam/media` → `@dam/domain` + `@dam/contracts` + `@dam/server-kit`；domain 不反向依赖任何上层包。

## 新增约定

- 只放可被其他语言直接翻译 / 复用的规则与类型；涉及 Prisma、Redis、ImageKit SDK 的实现放 `@dam/server-kit` 或 `@dam/media`。
- 修改 `BLOG_CACHE_SCHEMA` 等缓存结构常量时，同步更新相关文档与测试。
