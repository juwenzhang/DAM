# 项目协作总纲（AI Agent 入口）

## 1. 项目定位

个人博客 / 作品集 / 工作与实习经历数字枢纽。
技术底座：TanStack Start（React + Vite + file-router），Headless DAM 驱动的 Personal Dev Hub。

核心模块：

- 博客（Markdown）
- 作品集（Projects）
- 工作经历（Work）
- 实习经历（Internship）
- 聚合经历时间线（Experience）
- 统计看板（Stats）
- 关于页（About）

## 2. 技术栈与硬性约束

- 包管理器：强制 pnpm，禁止 package-lock.json / yarn.lock
- 框架：TanStack Start + TanStack Router（file-router）
- 数据层：TanStack Query + Server Functions
- UI：Tailwind CSS + Shadcn
- 代码质量：Biome
- 编译器：React Compiler
- i18n：Paraglide（当前可保留结构，按需启用）
- 部署：Vercel（生产 `main` → `https://dam.luhanxin.com`，测试 `test` → `https://test.dam.luhanxin.com`）
- Markdown：gray-matter + remark/rehype，代码高亮用 Shiki / rehype-pretty-code
- 安全：Markdown 输出必须 sanitize，防 XSS
- API 层决策：默认使用 Server Functions；不引入 tRPC；不默认引入 oRPC。未来若需对外公开类型安全 API，优先评估 oRPC。

## 3. 核心架构规则

- 所有第三方 API 必须经过服务端 Server Functions 代理：ImageKit 私有操作、GitHub、统计服务等
- 密钥只能放服务端环境变量，前端只调用自己的 Server Functions
- 外部接口失败时返回缓存或空状态，不能整页崩溃
- 统一缓存、限流、错误降级
- 类型安全，避免 any
- Monorepo 分层：契约放 `@dam/contracts`、纯领域规则放 `@dam/domain`、通用服务端运行时放 `@dam/server-kit`、媒体能力放 `@dam/media`、通知 Outbox 邮件放 `@dam/notifications`；`@dam/worker` 与 `@dam/collab` 只依赖 `@dam/*` 包。应用层不得绕过包入口引用 `packages/*/src` 或旧的 `#/modules/*/contracts/*`、`#/modules/*/domain/*` 路径；分层规则由 `pnpm check`（`scripts/check-architecture.mjs`）强制校验，说明见 `docs/architecture/workspace-packages.md`。

## 4. ImageKit 职责边界

图片与媒体：

- 作为媒体库 / DAM
- 支持 description、tags、customMetadata（title、author、category、projectId、company）
- 公司 Logo、项目截图、证书、头像统一走 ImageKit CDN + 变换参数

Markdown 文章：

- .md 作为原始文件存 ImageKit 的 posts 目录
- 不作为完整 CMS，只作原始文件存储 + CDN
- 维护 posts-index.json：slug、title、description、date、tags、coverImage、filePath
- 列表页读索引，详情页按 slug 拉 .md
- 服务端解析 frontmatter 与 Markdown
- 必须处理缓存刷新/版本参数，避免更新后读到旧内容
- 草稿不得放公开路径

## 5. 工作与实习经历数据规则

- 数据优先放仓库内 JSON/TS 文件
- 字段：id、type、company、companyLogo、role、department、location、startDate、endDate、summary、highlights、techStack、relatedProjectIds、links
- type 支持 full-time / internship / part-time / contract
- endDate 为 null 表示“至今”
- 支持 /work、/internship、/experience，且 /experience 支持类型筛选
- 公司 Logo 走 ImageKit

## 6. 文档导航（按需读取，不要默认全读）

- 产品范围：docs/product/prd.md
- 分阶段路线图：docs/product/roadmap.md
- 架构概览：docs/architecture/overview.md
- Workspace 包与分层：docs/architecture/workspace-packages.md（各包说明见 packages/*/README.md）
- 架构决策记录：docs/adr/
  - ep: docs/adr/ep-1-use-file-router.md
- 开发指南：docs/guides/development.md
- 内容发布流程：docs/guides/content-workflow.md
- PWA 可安装 Web App：docs/guides/pwa.md
- 知识库 RAG（工具集）：docs/guides/rag.md
- 环境变量模板：.env.example

规则：只在当前任务涉及对应领域时读取相关文档；不要每次加载全部 docs。

## 7. 执行规范

- 开始前先读取当前仓库状态，不要覆盖已有文件
- 新增依赖用 pnpm add，新增依赖前说明原因
- 按 docs/product/roadmap.md 分阶段推进，一次只做一个明确模块
- 先给简短计划，再修改代码
- 密钥只放服务端，不提交真实密钥
- 缺失 API Key 时用 mock/fallback，不要阻塞开发
- 完成后报告：改了什么、如何用 pnpm 验证、下一步建议
- 分支流程：从最新 `main` 切功能分支开发，完成后先合入 `test` 分支并在 `https://test.dam.luhanxin.com` 验证，通过后再合入 `main` 发布生产；不要把未经 `test` 验证的改动直接合入 `main`
