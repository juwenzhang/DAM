import { createFileRoute, Outlet } from "@tanstack/react-router";

/**
 * 旧作品集详情路径兼容层：具体重定向逻辑放在各子路由的 beforeLoad 中，
 * 统一跳到 /projects/github/$owner/$repo/...。
 */
export const Route = createFileRoute("/about/projects/$owner/$repo")({
	component: Outlet,
});
