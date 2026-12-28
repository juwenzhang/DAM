# @dam/collab

DAM 的 Hocuspocus / Yjs 协作 WebSocket 服务包：独立常驻进程入口、协作短时令牌签发 / 校验与 Yjs 文档快照持久化。

## 目录

```text
src/
├─ index.ts                         Hocuspocus Server 入口：鉴权、加载 / 保存文档、优雅退出（bin: dist/index.mjs）
├─ collab-token.server.ts          协作令牌签发、校验与权限判断（HMAC-SHA256）
└─ collab-document.service.server.ts  文档授权、读取 / 保存 Yjs 快照到 post_collab_documents
```

## 使用

- 服务进程：`pnpm collab:server`（自动构建并启动，默认端口 1234，部署见 `docs/guides/railway-services.md`）。
- Web 应用通过包入口引用服务逻辑：

```ts
import { loadCollabState } from "@dam/collab/collab-document.service.server";
import { createCollabToken, verifyCollabToken } from "@dam/collab/collab-token.server";
```

包采用源码直出（`exports: "./*": "./src/*.ts"`），tsdown 构建时通过 `deps.alwaysBundle: [/^@dam\//]` 将 `@dam/*` 源码一并打入 `dist/index.mjs`，不依赖根 `src` alias。

## 环境变量

- `COLLAB_TOKEN_SECRET`：协作令牌 HMAC 密钥（与 Web 端共用）。
- `PORT` / `HOST`、`COLLAB_STORE_DEBOUNCE_MS` / `COLLAB_STORE_MAX_DEBOUNCE_MS`。
- 数据库连接变量同 `@dam/server-kit`（PostgreSQL）。

## 依赖与边界

- 依赖 `@dam/contracts`、`@dam/server-kit`、`@hocuspocus/server`、`yjs`、Prisma / pg。
- 不引用应用层源码（禁止 `#/` / `@/`）；编辑器协作 seed 等应用逻辑保留在 `src/modules/collab/application/`。

## 验证

```bash
pnpm exec tsc --noEmit
pnpm test
pnpm --filter @dam/collab build
```
