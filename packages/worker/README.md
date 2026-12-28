# @dam/worker

DAM 的 Outbox 常驻 worker 入口：轮询 PostgreSQL `outbox_events` 并投递通知邮件，失败按退避策略重试。

## 目录

```text
src/
└─ index.ts    读取 .env.local、循环调用 @dam/notifications/outbox.server 的 processNotificationEmailOutbox，支持优雅退出
```

## 使用

```bash
# 本地常驻
pnpm outbox:worker

# 单次处理（不启动常驻循环）
pnpm outbox:process

# 构建独立产物
pnpm build:services
```

worker 只依赖 `@dam/notifications` 与 `@dam/server-kit`：tsdown 通过 `deps.alwaysBundle: [/^@dam\//]` 把 `@dam/*` 源码打入 `dist/index.mjs`，不再 alias 根 `src`。部署与常驻服务鉴权见 `docs/guides/railway-services.md`；Web 侧补偿端点见 `/api/internal/outbox`。

## 环境变量

- `OUTBOX_POLL_INTERVAL_MS`（默认 2000，最小 250）、`OUTBOX_BATCH_LIMIT`（默认 20，最大 100）。
- PostgreSQL 连接变量与邮件 Provider 变量同 `@dam/server-kit` / `@dam/notifications`。

## 验证

```bash
pnpm exec tsc --noEmit
pnpm test
pnpm build:services
```
