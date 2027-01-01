import handler from "@tanstack/react-start/server-entry";
import { resolveAutoLocaleRedirect } from "./lib/locale-auto";
import { paraglideMiddleware } from "./paraglide/server";

/**
 * TanStack Start 服务端入口：
 * 用 Paraglide middleware 在请求维度注入 locale（SSR 时消息函数读取 AsyncLocalStorage）。
 * 本地化 URL 的 delocalize / localize 交给 TanStack Router 的 rewrite 处理。
 */
export default {
	fetch(req: Request): Promise<Response> {
		const legacyManage = new URL(req.url).pathname.match(
			/^\/(?:(en|zh-CN)\/)?blog\/manage\/?$/,
		);
		if (legacyManage) {
			const url = new URL(req.url);
			const prefix = legacyManage[1] ? `/${legacyManage[1]}` : "";
			url.pathname = `${prefix}/settings/manage`;
			return Promise.resolve(Response.redirect(url, 308));
		}
		// 首次访问无语言前缀的页面时，按地区 / 浏览器语言自动重定向到对应语言版本
		const autoRedirect = resolveAutoLocaleRedirect(req);
		if (autoRedirect) {
			return Promise.resolve(autoRedirect);
		}
		return paraglideMiddleware(req, () => handler.fetch(req));
	},
};
