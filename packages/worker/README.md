# @dam/worker

DAM 的 Outbox 常驻 worker 入口：轮询 PostgreSQL `outbox_events` 并投递通知 / 公告邮件，失败按退避策略重试；周期性补发冷却后的 `FAILED` 邮件事件、对账卡死 `sending` 公告，防止邮件缺失。

## 目录

```text
src/
└─ index.ts    读取 .env.local、循环调用 @dam/notifications/outbox.server 的 processNotificationEmailOutbox（含失败补发、公告对账与批次投递），支持优雅退出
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
- `OUTBOX_MAINTENANCE_INTERVAL_MS`（默认 60000，最小 1000）：失败补发与公告对账的执行间隔；每次启动首轮立即执行。
- `OUTBOX_RETRY_COOLDOWN_MS`（默认 600000，即 10 分钟）：`FAILED` 邮件事件重新入队前的冷却时间。
- `OUTBOX_MAX_RECOVERY_ATTEMPTS`（默认 3）：单条事件最多自动恢复轮数。
- `OUTBOX_RECOVERY_MAX_AGE_MS`（默认 86400000，即 24 小时）：超过该年龄的失败事件不再自动补发。
- `ANNOUNCEMENT_SENDING_STALE_MS`（默认 900000，即 15 分钟）：公告停留在 `sending` 超过该时长且无活跃邮件事件时执行对账恢复。
- PostgreSQL 连接变量与邮件 Provider 变量同 `@dam/server-kit` / `@dam/notifications`。

## 验证

```bash
pnpm exec tsc --noEmit
pnpm test
pnpm build:services
```
