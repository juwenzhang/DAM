import { createRouter as createTanStackRouter } from "@tanstack/react-router";
import { setupRouterSsrQueryIntegration } from "@tanstack/react-router-ssr-query";
import {
	PageSkeleton,
	RouteError,
	RouteNotFound,
} from "./components/layout/RouteStates";
import { getContext } from "./integrations/tanstack-query/root-provider";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
	const context = getContext();

	const router = createTanStackRouter({
		routeTree,
		context,
		scrollRestoration: true,
		// 预加载：hover / 触屏按下即开始加载目标路由数据
		defaultPreload: "intent",
		defaultPreloadDelay: 80,
		// 预加载结果 30s 内有效，点击时直接用缓存数据渲染，避免重复请求
		defaultPreloadStaleTime: 30_000,
		defaultPreloadGcTime: 5 * 60_000,
		// loading / error / 404 全局兜底（具体路由可覆盖更贴合的骨架屏）
		defaultPendingComponent: PageSkeleton,
		defaultErrorComponent: RouteError,
		defaultNotFoundComponent: RouteNotFound,
		// 快速请求不闪骨架屏；慢请求保证骨架屏至少停留一小段时间，减少闪烁
		defaultPendingMs: 150,
		defaultPendingMinMs: 300,
	});

	setupRouterSsrQueryIntegration({ router, queryClient: context.queryClient });

	return router;
}

declare module "@tanstack/react-router" {
	interface Register {
		router: ReturnType<typeof getRouter>;
	}
}
