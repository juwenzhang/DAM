import handler from "@tanstack/react-start/server-entry";
import { paraglideMiddleware } from "./paraglide/server";

/**
 * TanStack Start 服务端入口：
 * 用 Paraglide middleware 在请求维度注入 locale（SSR 时消息函数读取 AsyncLocalStorage）。
 * 本地化 URL 的 delocalize / localize 交给 TanStack Router 的 rewrite 处理。
 */
export default {
	fetch(req: Request): Promise<Response> {
		return paraglideMiddleware(req, () => handler.fetch(req));
	},
};
