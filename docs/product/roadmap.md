# 路线图

本路线图按阶段推进：每个阶段只做一个明确模块，阶段之间有依赖（完成前一阶段的前置条件）。

## 阶段 0：初始化纠偏 — 已完成

- [x] 检查 CLI 生成结果
- [x] 删除 package-lock.json（如有），统一 pnpm
- [x] 确认 Biome / Query / Shadcn / Compiler / Paraglide 接入
- [x] 基础布局与路由骨架

验收：pnpm dev 可启动；无 npm/yarn 锁文件

## 阶段 1：内容闭环 — 已完成

- [x] posts-index.json 读取与 Markdown 解析
- [x] 博客列表/详情
- [x] sanitize + 代码高亮（含 Mermaid / GFM 表格 / 代码复制）
- [x] 博客数据构建期内联（`import.meta.glob`），修复 Nitro 生产路径问题
- [ ] ImageKit 服务端封装（规划中，当前本地数据可完整运行）

验收：无密钥可用 mock 渲染文章

## 阶段 2：作品集、工作与实习经历 — 已完成

- [x] 作品集页面（GitHub 动态元数据、排序、语言占比、活跃度、提交记录、README、代码浏览）
- [x] /work、/internship、/experience
- [x] endDate null 显示“至今”
- [ ] ImageKit Logo/图片（规划中，留空时渲染首字母徽标）

验收：筛选与时间线正常

## 阶段 3：统计与 API 聚合 — 已完成

- [x] GitHub 服务端代理封装（仓库 / commits / 活动 / language / README / code）
- [x] 可降级卡片/图表
- [x] TanStack Query 缓存与错误处理
- [x] MCP 服务端路由 `/api/github`、`/api/database`、`/api/mq`、`/api/vector`、`/api/register-config` 与 MCP Market 专栏页（`/projects/mcp`）及 5 个套件页；GitHub MCP 支持客户端自带 Token（`Authorization: Bearer`），不使用站点所有者 Token；Database MCP 支持 PostgreSQL / MySQL / MariaDB / SQL Server / MongoDB / Redis / Elasticsearch / ClickHouse 只读工具；MQ MCP 支持 Kafka / RabbitMQ / Pulsar / MQTT；Vector MCP 支持 Qdrant / Milvus / Weaviate / ChromaDB / Neo4j；Register & Config MCP 支持 etcd / ZooKeeper / Nacos / Consul（均仅公网远程主机、只读）；5 个套件均支持标准 MCP Streamable HTTP 接入，套件页提供 Claude Code CLI / `.mcp.json` 配置示例

验收：外部 API 失败时页面不崩

## 阶段 4：优化与部署 — 进行中

- [x] SEO / GEO：每页 head、canonical、OG / Twitter、JSON-LD、robots.txt、sitemap.xml、llms.txt、默认 OG 图
- [x] 骨架屏（按路由定制）、错误边界、404 状态码
- [x] Link 预加载（intent + 30s 预加载缓存）
- [x] 缓存策略（GitHub 内存缓存 + TanStack Query staleTime + 路由预加载缓存）
- [x] Vercel 部署说明（含 GitHub Token 配置见 `docs/guides/development.md`）
- [x] 文档更新（架构、PRD、SOP、ADR）
- [x] Blog MCP：`/api/blog` 远程端点（站内令牌鉴权、`mcp_users` 权限表、工具级权限、写操作幂等、`/account/mcp` 令牌与权限管理页）
- [x] 站点内容 DB 化：个人资料 / 作品集在线 CRUD（`/settings/manage`），关于页双语内容、研发兴趣、技术能力分组、精选项目与自定义 FAQ 在线编辑（`/settings/about`，`SiteProfile.aboutContent`）
- [x] 多用户迭代：统一 `users` 表与头像、`post_collaborators` 协作者、文章公开/私有可见性、个人文章管理页 `/account/posts`、审核流 `/settings/manage?status=pending_review` 与 `PENDING_REVIEW`、站内通知与 Header 铃铛、Resend 邮件（可降级）、访客权限申请审批、博客全文/标签/协作者搜索筛选、`searchText` 回填与缓存 schema 升级

验收：生产构建下页面 SSR 正常、SEO 标签完整、404 状态码正确、导航有骨架屏与预加载

> 2026-12-20 完成 SEO / GEO 与路由体验优化，记录见 `docs/guides/seo-geo.md` 与 `docs/adr/ep-2-seo-geo-route-states.md`。

## 阶段 5：国际化（i18n）— 进行中

- [x] Paraglide 启用 `zh-CN` 默认 + `en`（`/en/...` URL 前缀）
- [x] SSR middleware + TanStack Router URL rewrite + Header 语言切换
- [x] 按地区 / 浏览器语言自动决定语言（首次访问 307 重定向 + 手动选择 cookie 记忆）
- [x] 文案统一收敛到 `messages/zh-CN.json` 与 `messages/en.json`
- [x] 首批迁移：Header / Footer / 主题切换 / 首页 Hero 与统计 / GitHub 活跃度 / 404
- [ ] 剩余页面迁移：关于、博客、作品集、Material Icons、工作 / 实习 / 时间线
- [ ] 多语言 SEO 增强：`hreflang` 与多语言 sitemap 入口

验收：`/` 中文与 `/en/` 英文 SSR 正常、语言切换可用、已迁移页面无硬编码文案

记录见 `docs/guides/i18n.md`。

## 后续建议

- 线上配置真实域名 `VITE_SITE_URL=https://dam.luhanxin.com`（Vercel 环境变量 + 火山引擎 DNS 解析，见 `docs/guides/development.md`），提交 sitemap 到 Google Search Console / Bing Webmaster Tools
- 接入 ImageKit（博客原始文件与图片素材）并保持现有 Server Functions / 内容索引结构
- 统计看板（Stats）页面按需启用
