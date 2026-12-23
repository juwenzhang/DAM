# Resend 通知邮件接入与模板配置

站点通知邮件使用 Resend 官方 Node.js SDK，并通过 Resend 托管的 Template 发送；代码里只传模板变量，不再维护整段 HTML 字符串。

## 1. 环境变量

```env
RESEND_API_KEY=
NOTIFICATION_FROM_EMAIL=DAM <notifications@dam.luhanxin.com>
OWNER_NOTIFICATION_EMAIL=
# Resend Template 的 alias 或 id；默认 dam-notification
RESEND_NOTIFICATION_TEMPLATE_ID=dam-notification
```

要求：

- `NOTIFICATION_FROM_EMAIL` 必须使用 Resend 已验证域名下的地址，不能使用 Gmail / QQ 等公共邮箱域名。
- `OWNER_NOTIFICATION_EMAIL` 是收件人，不需要在 Resend 验证。
- `RESEND_API_KEY` 只需授予「发送邮件」权限；模板在 Resend 控制台创建和发布。
- 修改 Vercel Production 环境变量后需要重新部署。
- 未配置 `RESEND_API_KEY` 或 `NOTIFICATION_FROM_EMAIL` 时返回 `skipped`，站内通知仍然正常写入。

## 2. Resend 域名验证

在 Resend 控制台打开域名，按 **Records** 页面逐条添加 DNS 记录，然后点击 **Verify DNS Records**。状态含义：

| 状态          | 含义                                              |
| ------------- | ------------------------------------------------- |
| `Not Started` | 域名已添加，但还没有开始验证                      |
| `Pending`     | 已验证提交，Resend 正在检查 DNS                   |
| `Verified`    | 可以发送                                          |
| `Failed`      | 超过 72 小时仍无法检测到记录，修正 DNS 后重启验证 |

不同域名生成的记录值不同，必须以控制台显示为准；Cloudflare 下 CNAME 记录需使用 DNS only（灰云）。

## 3. 通知模板

模板源文件：`docs/guides/resend-notification-template.html`。

模板变量（Resend 模板中使用 `{{{VARIABLE_NAME}}}`）：

| 变量          | 说明                     |
| ------------- | ------------------------ |
| `PREHEADER`   | 邮件预览文本             |
| `EYEBROW`     | 事件类型，如「权限申请」 |
| `BADGE`       | 英文徽章，如 `ACCESS`    |
| `TITLE`       | 通知标题                 |
| `BODY`        | 通知正文（保留换行）     |
| `CTA`         | 按钮文案                 |
| `LINK_URL`    | 按钮与兜底链接           |
| `SITE_URL`    | 站点根地址               |
| `SITE_DOMAIN` | 站点域名                 |
| `ACCENT`      | 主题色                   |
| `DATE`        | 当前日期                 |

注意：Resend 模板变量不会自动 HTML 转义，代码侧已对用户可见字段做转义。

### 模板复用策略

当前所有站内通知共用一个 Resend 托管模板 `dam-notification`，不按事件复制多份 HTML。`src/modules/notifications/infrastructure/email.server.ts` 中的 `TYPE_META` 根据通知类型切换 `EYEBROW` / `BADGE` / `CTA` / `ACCENT`，因此新增事件只需扩展 `NotificationType` 与 `TYPE_META`，无需在 Resend 控制台新建模板。

当前支持的事件类型：

| 事件                   | 说明                            | 收件人            |
| ---------------------- | ------------------------------- | ----------------- |
| `POST_SUBMITTED`       | 作者提交文章审核                | 站长              |
| `POST_APPROVED`        | 审核通过                        | 文章作者 / 提交人 |
| `POST_REJECTED`        | 审核驳回                        | 文章作者 / 提交人 |
| `PERMISSION_REQUESTED` | MCP 权限申请                    | 站长              |
| `PERMISSION_APPROVED`  | MCP 权限申请通过                | 申请人            |
| `PERMISSION_REJECTED`  | MCP 权限申请驳回                | 申请人            |
| `USER_REGISTERED`      | 首次 GitHub 登录创建站点账号    | 新用户            |
| `USER_ROLE_CHANGED`    | 站长修改站点角色                | 被修改用户        |
| `PERMISSION_UPDATED`   | 站长直接调整 MCP 权限或启停访问 | 被修改用户        |

在 Resend 控制台的 Templates 页面新建模板：

1. 名称：`DAM 通知邮件`；
2. alias：`dam-notification`；
3. 将 `docs/guides/resend-notification-template.html` 的内容粘贴到 HTML 编辑器；
4. 添加上述变量（无 fallback 的变量发送时必须提供，建议全部设置 fallback）；
5. 发布模板。

发送时代码使用 `template: { id: process.env.RESEND_NOTIFICATION_TEMPLATE_ID || "dam-notification", variables: {...} }`。

## 4. 发送与降级

- 使用 `resend.emails.send(...)`，请求带 8 秒超时与基于 `notification.id` 的 `idempotencyKey`；
- Resend SDK 返回 `{ data, error }`，错误写入 `notifications.email_error`；
- 发送成功写入 `notifications.email_sent_at`；
- `skipped` 会写入 `email_error = skipped: <reason>`，便于排查配置缺失；
- 通知创建时在同一 PostgreSQL 事务写入 `notifications` 与 `outbox_events`（`notification.email`），创建后尽力即时投递；失败或进程退出由 `pnpm outbox:process` / `/api/internal/outbox` 补偿（GitHub Actions 每 5 分钟调用一次）；
- 邮件发送是 best-effort，不阻塞站内通知与主业务。
