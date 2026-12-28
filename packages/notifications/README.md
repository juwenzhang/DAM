# @dam/notifications

DAM 的通知邮件 Outbox 消费者：把 `notification.email` 事件转换为邮件发送，并回写通知发送状态。Web 应用的即时触发与常驻 worker 共用本包。

## 目录

```text
src/
├─ outbox.server.ts   消费 notification.email 批次、校验 payload、查通知与收件人、调用邮件发送并回写 emailSentAt / emailError
└─ email.server.ts    通知 → Resend 模板变量构造（TYPE_META 控制 eyebrow / badge / CTA / accent）
```

## 使用

```ts
import {
  NOTIFICATION_EMAIL_OUTBOX,
  processNotificationEmailOutbox,
  scheduleNotificationEmailOutbox,
} from "@dam/notifications/outbox.server";
```

- Web 创建通知后调用 `scheduleNotificationEmailOutbox()` 尽力即时投递；
- 常驻 worker（`@dam/worker`）与 `pnpm outbox:process` / `/api/internal/outbox` 调用 `processNotificationEmailOutbox` 补偿重试。

## 依赖与边界

- 依赖 `@dam/contracts`、`@dam/server-kit`（Prisma、Outbox、Mail）与 `zod`。
- 不引用应用层源码（禁止 `#/` / `@/`）。新增通知类型需同步 `@dam/contracts/notifications/notification` 与 `email.server.ts` 的 `TYPE_META`。

## 验证

```bash
pnpm exec tsc --noEmit
pnpm test
```
