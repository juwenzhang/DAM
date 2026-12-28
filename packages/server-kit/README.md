# @dam/server-kit

DAM 的通用服务端运行时包：数据库连接、Redis 缓存、HTTP 响应 / 限流 / OpenAPI、MCP 运行时、Outbox、邮件 Provider 与远程网络安全。它不包含具体业务用例，也不引用应用层源码。

## 目录

```text
src/
├─ cache/redis.server.ts          ioredis 客户端、JSON / Buffer 缓存、博客版本键、限流桶 Lua 计数
├─ db/
│  ├─ prisma.server.ts            PrismaClient（@prisma/adapter-pg）单例与连接串规范化
│  ├─ postgres-url.ts             `sslmode=require` 兼容处理（也被 prisma.config.ts 使用）
│  ├─ mongo.server.ts             MongoDB 读模型懒连接 / 失败降级（无 MONGODB_URI 时返回 null）
│  └─ generated/prisma/           Prisma Client 生成产物（gitignore，不手改）
├─ http/
│  ├─ api-response.server.ts      /api/v1 统一 { data } / { error } 信封与分页校验
│  ├─ api-rate-limit.server.ts    分层限流（API Key / 会话 / 设备指纹 / IP 兜底，Redis Lua + 内存降级）
│  └─ openapi.server.ts           OpenAPI 3.1 文档生成（依赖 @dam/contracts）
├─ mail/                          MailProvider 契约、Resend 实现、按环境变量解析 Provider
├─ mcp/                           Streamable HTTP / JSON-RPC 处理、远程套件路由、限流、幂等、结果序列化
├─ outbox/outbox.server.ts        事务内入队、原子领取、指数退避重试
└─ security/remote-network.ts     SSRF / 内网地址守卫
```

## 使用

```ts
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { getMongoCollection } from "@dam/server-kit/db/mongo.server";
import { cacheGetJson, cacheSetJson } from "@dam/server-kit/cache/redis.server";
import { jsonResponse, errorResponse } from "@dam/server-kit/http/api-response.server";
import { enqueueOutboxEvent } from "@dam/server-kit/outbox/outbox.server";
```

## 环境与构建说明

- PostgreSQL 生成目录已迁到 `packages/server-kit/src/generated/prisma`，由 `pnpm install` 的 postinstall / `pnpm exec prisma generate` 生成；修改 `prisma/schema.prisma` 后执行 `pnpm db:push`。
- 依赖环境变量：`POSTGRES_PRISMA_URL` / `POSTGRES_URL` / `POSTGRES_URL_NON_POOLING`、`MONGODB_URI`（可选）、`UPSTASH_REDIS_URL` / `REDIS_URL`、`RESEND_API_KEY` / `NOTIFICATION_FROM_EMAIL` 等，缺失时按各模块的降级策略运行。
- 包采用源码直出（`exports: "./*": "./src/*.ts"`）；常驻服务通过 tsdown `deps.alwaysBundle: [/^@dam\//]` 把 `@dam/*` 一并打入独立产物。

## 分层约束

- 允许依赖 `@dam/contracts`（及 Node 内置模块、Prisma / Redis / MongoDB / MCP SDK / Resend / zod 等第三方运行时）。
- 禁止引用应用路径 `#/`、`@/`、`src/`，禁止相对引用越出包目录。
- 约束由 `pnpm check` 中的 `scripts/check-architecture.mjs` 强制校验。

## 新增约定

- 只放与业务无关的通用能力；带业务语义的用例放各模块 application 或对应领域包（如 `@dam/media`、`@dam/notifications`）。
- 新增 `.server` 文件沿用现有导出路径命名，导入时使用 `@dam/server-kit/<目录>/<文件名>`。
