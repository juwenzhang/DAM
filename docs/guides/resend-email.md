# Resend 通知邮件接入与模板配置

站点通知邮件使用 Resend 官方 Node.js SDK，并通过 Resend 托管的 Template 发送；代码里只传模板变量，不再维护整段 HTML 字符串。

## 1. 环境变量

```env
RESEND_API_KEY=
NOTIFICATION_FROM_EMAIL=DAM <notifications@dam.luhanxin.com>
OWNER_NOTIFICATION_EMAIL=
# Resend Template 的 alias 或 id；默认 dam-notification
RESEND_NOTIFICATION_TEMPLATE_ID=dam-notification
# 公告 / 上线通知模板的 alias 或 id；默认 dam-announcement
RESEND_ANNOUNCEMENT_TEMPLATE_ID=dam-announcement
```

要求：

- `NOTIFICATION_FROM_EMAIL` 必须使用 Resend 已验证域名下的地址，不能使用 Gmail / QQ 等公共邮箱域名。
- `OWNER_NOTIFICATION_EMAIL` 是收件人，不需要在 Resend 验证。
- `RESEND_API_KEY` 只需授予「发送邮件」权限；模板在 Resend 控制台创建和发布，也可通过 Templates API（`POST /templates` 后 `POST /templates/:id/publish`）上传 HTML 与变量并设置 alias。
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

当前所有站内通知共用一个 Resend 托管模板 `dam-notification`，不按事件复制多份 HTML。`@dam/notifications/email.server.ts` 中的 `TYPE_META` 根据通知类型切换 `EYEBROW` / `BADGE` / `CTA` / `ACCENT`，因此新增事件只需扩展 `NotificationType` 与 `TYPE_META`，无需在 Resend 控制台新建模板。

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
| `ANNOUNCEMENT`         | 站点公告 / 维护通知站内通知     | 公告收件人        |
| `RELEASE_UPDATE`       | 上线通知站内通知                | 公告收件人        |

> 公告收件人的邮件不走 `dam-notification`，而是使用独立模板 `dam-announcement`（见下一节）；`ANNOUNCEMENT` / `RELEASE_UPDATE` 仅作为站内通知类型与 `TYPE_META` 兜底。

在 Resend 控制台的 Templates 页面新建模板：

1. 名称：`DAM 通知邮件`；
2. alias：`dam-notification`；
3. 将 `docs/guides/resend-notification-template.html` 的内容粘贴到 HTML 编辑器；
4. 添加上述变量（无 fallback 的变量发送时必须提供，建议全部设置 fallback）；
5. 发布模板。

发送时代码使用 `template: { id: process.env.RESEND_NOTIFICATION_TEMPLATE_ID || "dam-notification", variables: {...} }`。

### 公告 / 上线通知模板（`dam-announcement`）

模板源文件：`docs/guides/resend-announcement-template.html`。用于 `/settings/manage?tab=announcements`、`/api/v1/announcements` 与 Announcements MCP 发送的公告 / 上线通知（Outbox 事件类型 `announcement.email`）。

模板变量（Resend 模板中使用 `{{{VARIABLE_NAME}}}`）：

| 变量          | 说明                                                      |
| ------------- | --------------------------------------------------------- |
| `PREHEADER`   | 邮件预览文本（摘要 / AI 摘要 / 正文首句）                 |
| `KIND`        | 公告类型：`release` / `announcement` / `maintenance`      |
| `EYEBROW`     | 事件类型，如「版本上线」「站点公告」「维护通知」          |
| `BADGE`       | 英文徽章，如 `RELEASE` / `NOTICE` / `MAINTENANCE`         |
| `TITLE`       | 公告标题                                                  |
| `SUMMARY`     | 公告摘要                                                  |
| `AI_SUMMARY`  | AI 总结（可选，预留给 GitHub AI 代码审查摘要）            |
| `BODY_HTML`   | 服务端 Markdown 渲染并 sanitize 后的正文 HTML（原样插入） |
| `BODY`        | 正文纯文本（已去除 Markdown 标记，供模板按需使用）        |
| `CTA`         | 按钮文案                                                  |
| `LINK_URL`    | 按钮与兜底链接                                            |
| `SITE_URL`    | 站点根地址                                                |
| `SITE_DOMAIN` | 站点域名                                                  |
| `ACCENT`      | 主题色                                                    |
| `DATE`        | 当前日期                                                  |

在 Resend 控制台创建第二个托管模板：

1. 名称：`DAM 公告邮件`；
2. alias：`dam-announcement`；
3. 将 `docs/guides/resend-announcement-template.html` 的内容粘贴到 HTML 编辑器；
4. 添加上述变量（`BODY_HTML` 在模板中使用三花括号原样插入；`SUMMARY` / `AI_SUMMARY` 为空时仅显示空区块）；
5. 发布模板，并把 `RESEND_ANNOUNCEMENT_TEMPLATE_ID=dam-announcement` 写入环境变量。

`BODY_HTML` 来自 `src/modules/blog/infrastructure/markdown.server.ts` 的 `parseMarkdown`（`rehype-sanitize` 过滤），其余变量同样在代码侧做过 HTML 转义。

## 4. 发送与降级

- 使用 `resend.emails.send(...)`，请求带 8 秒超时与基于 `notification.id` 的 `idempotencyKey`；
- Resend SDK 返回 `{ data, error }`，错误写入 `notifications.email_error`；
- 发送成功写入 `notifications.email_sent_at`；
- `skipped` 会写入 `email_error = skipped: <reason>`，便于排查配置缺失；
- 通知创建时在同一 PostgreSQL 事务写入 `notifications` 与 `outbox_events`（`notification.email`），创建后尽力即时投递；失败或进程退出由 `pnpm outbox:process` / `/api/internal/outbox` 补偿（GitHub Actions 每 5 分钟调用一次）；
- 公告发送时站内通知直接写入 `notifications`（不再重复入 `notification.email`），邮件按收件人写入 `outbox_events`（`announcement.email`），由 Outbox 处理器调用 `sendAnnouncementEmail` 并以 `announcement/<id>/<recipientId>` 作为 Resend 幂等键；发送结果回写 `announcement_recipients` 与公告计数；
- 邮件发送失败未超过 `maxAttempts` 时按指数退避重试；进入 `FAILED` 后 worker / cron 会在冷却期（默认 10 分钟）后自动重新入队，默认最多恢复 3 轮、最长 24 小时；非法 payload 与 Resend 不可重试 4xx 标记为 `permanent_failure`，不自动补发；
- 公告失败 / 部分失败收件人可在 `/settings/manage?tab=announcements` 点击「重试失败」：优先重放 `FAILED` 的 `announcement.email` 事件，没有历史失败事件时重新派发未送达收件人；
- `/api/internal/outbox` 每次还会触发 `dispatchDueAnnouncements()`，派发 `scheduledAt` 已到期的定时公告（GitHub Actions 每 5 分钟调用）；
- 邮件发送是 best-effort，不阻塞站内通知与主业务。
