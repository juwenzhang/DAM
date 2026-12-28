# ADR-0001: 使用 file-based routing（`src/routes` 文件约定）

- Status: Accepted
- Date: 2026-12-18

## 背景

项目使用 TanStack Start。路由可以手写也可以基于文件约定；项目目标是减少样板代码，让路由与源码位置一致。

## 决策

- 路由采用 file-based routing：`src/routes` 下的文件自动生成路由，路由树由 TanStack Router 生成（`src/routeTree.gen.ts`）。
- 新增路由：在 `src/routes` 下新建文件，无需手动注册。

## 理由

- 减少路由注册样板。
- 与项目技术栈（TanStack Router）一致。

## 后果

- 路由文件即路由；修改/删除路由时由开发服务器自动更新路由树（也可执行 `pnpm build` / `pnpm exec vite build` 重新生成）。
- 路由命名与目录结构需遵循文件约定。

## 相关

- CLAUDE.md（技术栈与执行规范）
- docs/architecture/overview.md
