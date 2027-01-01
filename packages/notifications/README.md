# @dam/notifications

DAM 的通知邮件 Outbox 消费者：把 `notification.email` / `announcement.email` 事件转换为邮件发送并回写投递状态，同时负责失败邮件自动补发与卡死公告对账。Web 应用的即时触发、cron 端点与常驻 worker 共用本包。

## 目录

```text
src/
├─ outbox.server.ts       消费邮件批次、校验 payload、失败事件冷却后重新入队、卡死公告对账，查通知与收件人并调用邮件发送
├─ announcement.server.ts 公告邮件事件处理、收件人投递状态实时刷新、卡死 sending 对账与失败收件人手动重试
└─ email.server.ts        通知 / 公告 → Resend 模板变量构造（TYPE_META / ANNOUNCEMENT_KIND_META 控制文案与配色）
```

## 使用

```ts
import {
  NOTIFICATION_EMAIL_OUTBOX,
  processNotificationEmailOutbox,
  recoverFailedEmailOutboxEvents,
  scheduleNotificationEmailOutbox,
} from "@dam/notifications/outbox.server";
import { retryFailedAnnouncementEmails } from "@dam/notifications/announcement.server";
```

- Web 创建通知后调用 `scheduleNotificationEmailOutbox()` 尽力即时投递（`maintenance: false`）；
- 常驻 worker（`@dam/worker`）与 `pnpm outbox:process` / `/api/internal/outbox` 调用 `processNotificationEmailOutbox`：默认先执行失败补发与卡死公告对账，再处理 `PENDING` 批次；
- 失败邮件事件在冷却期后自动重新入队（`OUTBOX_RETRY_COOLDOWN_MS` 默认 10 分钟、`OUTBOX_MAX_RECOVERY_ATTEMPTS` 默认 3 轮、`OUTBOX_RECOVERY_MAX_AGE_MS` 默认 24 小时）；`OutboxPermanentError`（非法 payload、Resend 不可重试 4xx）会标记 `permanent_failure`，不进入自动补发；
- 公告停留在 `sending` 超过 `ANNOUNCEMENT_SENDING_STALE_MS`（默认 15 分钟）且无活跃邮件事件时，遗留 `pending` 收件人标记为 `failed` 并刷新公告状态；`retryFailedAnnouncementEmails(announcementId)` 用于站长在面板手动重试失败收件人。

## 依赖与边界

- 依赖 `@dam/contracts`、`@dam/server-kit`（Prisma、Outbox、Mail）与 `zod`。
- 不引用应用层源码（禁止 `#/` / `@/`）。新增通知类型需同步 `@dam/contracts/notifications/notification` 与 `email.server.ts` 的 `TYPE_META`。

## 验证

```bash
pnpm exec tsc --noEmit
pnpm test
```
