# 产品需求文档（PRD）

## 目标

构建个人博客、作品集、工作/实习经历与统计数据的统一展示站点，同时让内容可被搜索引擎与 AI 答案引擎检索和引用。

## 目标用户

- 招聘方 / 合作方
- 技术同行
- 自己长期维护的数字档案
- 搜索引擎与 AI 搜索 / 浏览类爬虫（GEO）

## 核心功能

1. 博客列表与详情：Markdown 渲染、代码高亮、标签、封面图
   - 列表页读 posts-index.json；详情页按 slug 拉 .md；frontmatter 由服务端解析（gray-matter）；代码高亮用 Shiki / rehype-pretty-code；Markdown 输出必须 sanitize，防 XSS。
   - 当前仓库内数据通过 Vite `import.meta.glob` 构建期内联，保证 Nitro / Vercel 生产 SSR 可用；未来切 ImageKit 时保持 Server Functions 接口不变。
   - 详情页展示 TL;DR（description）、作者与发布时间。
2. 作品集：项目列表、详情、技术栈、链接、截图、主所有者在线编辑项目元数据与项目时间线（公开作品集页提供管理入口）
   - Logo / 截图统一走 ImageKit CDN + 变换参数。
   - 项目详情包含概览（后台维护的双语项目详情 Markdown、活跃度 / 提交记录）、代码浏览、README / 中文 README；作品集下提供 MCP Market 专栏（`/about/projects/mcp`），以套件页承载 GitHub / Database / MQ / Vector / Register & Config 五套 MCP Playground。
   - MCP GitHub 套件使用用户自带的 GitHub Token（客户端通过 `Authorization: Bearer` 请求头配置），不消耗站点所有者 Token；未携带 Token 时回退到 GitHub 免认证公开接口。
   - Database MCP 支持常见数据库的远程只读探索：PostgreSQL、MySQL、MariaDB、SQL Server、MongoDB、Redis、Elasticsearch、ClickHouse；仅允许公网远程主机，写操作被禁用。
   - MQ MCP 支持 Apache Kafka、RabbitMQ、Apache Pulsar、MQTT 的远程只读探索（拓扑、堆积/状态、订阅与消息采样）；Vector MCP 支持 Qdrant、Milvus、Weaviate、ChromaDB、Neo4j（collection / schema、向量检索、图标签与只读 Cypher）；Register & Config MCP 支持 etcd、ZooKeeper、Nacos、Consul（集群、服务/实例、健康检查、KV 与配置读取）。三套工具均仅允许公网远程主机、全部只读。
3. 经历 /about/experience（关于页「经历」Tab）：工作、校园、项目与 GitHub 统一时间线 + 分类筛选；工作卡片左栏，校园 / 项目 / GitHub 右栏；主所有者可在 `/settings/manage?tab=experience` 动态增删改工作 / 实习 / 校园 / GitHub 经历（旧 /experience、/work、/internship 重定向至此）
4. 统计看板：GitHub / 编码统计等，可降级
5. 关于页：联系方式、技术栈、可见 FAQ 区块（配 `FAQPage` 结构化数据）
6. 路由体验与 SEO / GEO：
   - 每个异步路由有骨架屏 loading、错误边界与 404 处理；内部 `<Link>` 支持 intent 预加载。
   - 每个公开页面有唯一 title / description / canonical / Open Graph / Twitter Card / JSON-LD。
   - 提供 `/robots.txt`（放行 AI 搜索爬虫）、`/sitemap.xml`、`/llms.txt`。

## 明确不做 / 暂不做

- 不做复杂后台 CMS
- 不默认做多用户登录
- 不引入 WorkOS
- 不默认引入 tRPC / oRPC

## 验收标准

- 无密钥时可用 mock 数据运行
- 页面有加载态、错误边界；不存在的文章 / 项目 / 路径返回 404 状态码
- 每个页面 title / description / canonical 唯一且为绝对 URL，OG / Twitter / JSON-LD 完整
- `/robots.txt`、`/sitemap.xml`、`/llms.txt` 可访问且与内容数据同步
- Markdown 输出已 sanitize
- 手机与桌面可用
- `pnpm exec tsc --noEmit`、Biome 检查、`pnpm build` 通过
