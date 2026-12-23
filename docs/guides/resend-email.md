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
- 邮件发送仍是 best-effort，不阻塞站内通知与主业务；后续可接入 Outbox 做可靠重试。
