# @dam/contracts

DAM 的纯契约包：类型、zod schema、共享常量与协议元数据，供 Web 应用、REST API、MCP 与常驻服务共用。它也是未来用其他语言实现 DAM 时的协议边界（类型 / schema 可导出为 JSON Schema / OpenAPI）。

## 目录

```text
src/
├─ auth/          actor.ts / viewer.ts / api-key.ts / session.ts（Actor、scope、API Key DTO、Cookie 常量）
├─ blog/          api.ts / post.ts / review.ts / share.ts（公开 API、发布、审核、分享 DTO）
├─ collab/        collab.ts（协作令牌 payload 与文档名校验）
├─ mcp/           permissions.ts / types.ts / remote.ts（权限矩阵、管理视图、远程连接类型）
├─ notifications/ notification.ts（通知视图与邮件结果类型）
├─ projects/      project.ts / cover.ts（作品集后台 DTO、封面上传结果）
├─ site/          site.ts（个人资料、关于页与站点启动数据 DTO）
└─ users/         user.ts（站点用户 DTO）
```

## 使用

包采用源码直出（`exports: "./*": "./src/*.ts"`），导入路径即文件相对路径：

```ts
import { assertOwnerActor, type Actor } from "@dam/contracts/auth/actor";
import { API_KEY_SCOPES } from "@dam/contracts/auth/api-key";
import type { Post } from "@dam/contracts/blog/post";
import { SESSION_COOKIE_NAME } from "@dam/contracts/auth/session";
```

## 分层约束

- 只允许依赖 `@dam/domain` 与 `zod`，其余依赖（React、Node 内置模块、Tiptap、应用路径 `#/` / `@/`）一律禁止。
- 凭据、密钥、运行时 IO（数据库 / 网络 / 环境变量）不得写入本包。
- 约束由 `pnpm check` 中的 `scripts/check-architecture.mjs` 强制校验。

## 新增约定

- 按业务模块建子目录；一个概念一个文件，文件名即导入子路径（如 `@dam/contracts/blog/api`）。
- 纯领域类型与规则优先放在 `@dam/domain`，契约层只保留跨端 DTO / schema / 常量，必要时从 domain 复用类型。
- 避免引入依赖 Tiptap 等 UI 框架的配置（例如编辑器扩展保留在应用的 `src/modules/blog/editor-extensions.ts`）。
