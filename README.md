# Personal Dev Hub

个人博客 / 作品集 / 工作经历 / 实习经历 / 统计看板的数字枢纽。

## 技术栈
- 框架：TanStack Start + TanStack Router（file-router）
- 数据层：TanStack Query + Server Functions
- UI：Tailwind CSS + Shadcn
- 代码质量：Biome；编译器：React Compiler
- i18n：Paraglide（已启用 `zh-CN` 默认 + `en`，文案统一放 `messages/*.json`）
- 部署：Vercel

## 快速开始
```bash
pnpm install
pnpm dev
```

## 常用命令
- `pnpm add <pkg>`：新增依赖
- `pnpm build`：构建
- `pnpm lint` / `pnpm format`：Biome 检查 / 格式化

## 文档导航
- 产品范围：docs/product/prd.md
- 分阶段路线图：docs/product/roadmap.md
- 架构概览：docs/architecture/overview.md
- 开发指南：docs/guides/development.md
- 内容发布流程：docs/guides/content-workflow.md
- Vercel Integrations 接入教程：docs/guides/vercel-integrations.md
- 文件上传选型与 ImageKit 学习指南：docs/guides/imagekit-upload.md
- ImageKit 目录设计与操作指导：docs/guides/imagekit-operations.md
- 博客存储迁移设计：docs/architecture/blog-storage-migration.md
- SEO / GEO 与路由体验 SOP：docs/guides/seo-geo.md
- 国际化（i18n）指南：docs/guides/i18n.md
- 自定义域名实操记录：docs/guides/custom-domain.md
- 视觉素材与 OG 图：docs/guides/visual-assets.md
- 架构决策记录：docs/adr/（`ep-1-use-file-router.md`、`ep-2-seo-geo-route-states.md`）
