import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Scripts,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { BackToTop } from "#/components/layout/BackToTop";
import { ExternalLinkGuard } from "#/components/layout/ExternalLinkGuard";
import { Footer } from "#/components/layout/Footer";
import { Header } from "#/components/layout/Header";
import { ThemeModeSwitcher } from "#/components/layout/ThemeModeSwitcher";
import {
	DEFAULT_OG_IMAGE,
	DEFAULT_OG_IMAGE_ALT,
	SITE_DESCRIPTION,
	SITE_LOCALE,
	SITE_NAME,
	SITE_URL,
} from "#/lib/seo";
import TanStackQueryDevtools from "../integrations/tanstack-query/devtools";
import appCss from "../styles.css?url";

interface MyRouterContext {
	queryClient: QueryClient;
}

const DEFAULT_TITLE = "DAM — luhanxin 的个人开发枢纽";

export const Route = createRootRouteWithContext<MyRouterContext>()({
	beforeLoad: () => {
		if (typeof document !== "undefined") {
			document.documentElement.setAttribute("lang", "zh-CN");
		}
	},

	head: () => ({
		meta: [
			{ charSet: "utf-8" },
			{
				name: "viewport",
				content: "width=device-width, initial-scale=1, viewport-fit=cover",
			},
			{ name: "theme-color", content: "#221819" },
			{ title: DEFAULT_TITLE },
			{ name: "description", content: SITE_DESCRIPTION },
			{ name: "author", content: "luhanxin" },
			{ name: "robots", content: "index, follow" },
			// 默认社交分享标签，子路由会用各自的 title / description / url 覆盖
			{ property: "og:type", content: "website" },
			{ property: "og:site_name", content: SITE_NAME },
			{ property: "og:locale", content: SITE_LOCALE },
			{ property: "og:title", content: DEFAULT_TITLE },
			{ property: "og:description", content: SITE_DESCRIPTION },
			{ property: "og:url", content: SITE_URL },
			{ property: "og:image", content: `${SITE_URL}${DEFAULT_OG_IMAGE}` },
			{ property: "og:image:width", content: "1200" },
			{ property: "og:image:height", content: "630" },
			{ property: "og:image:alt", content: DEFAULT_OG_IMAGE_ALT },
			{ name: "twitter:card", content: "summary_large_image" },
			{ name: "twitter:title", content: DEFAULT_TITLE },
			{ name: "twitter:description", content: SITE_DESCRIPTION },
			{ name: "twitter:image", content: `${SITE_URL}${DEFAULT_OG_IMAGE}` },
			{ name: "twitter:image:alt", content: DEFAULT_OG_IMAGE_ALT },
		],
		links: [
			{ rel: "icon", href: "/avatar.png", type: "image/png" },
			{ rel: "apple-touch-icon", href: "/avatar.png" },
			{ rel: "preconnect", href: "https://fonts.googleapis.com" },
			{
				rel: "preconnect",
				href: "https://fonts.gstatic.com",
				crossOrigin: "anonymous",
			},
			{ rel: "dns-prefetch", href: "https://cdn.simpleicons.org" },
			{ rel: "preload", as: "image", href: "/avatar.png" },
			{ rel: "stylesheet", href: appCss },
		],
	}),
	shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
	return (
		<html lang="zh-CN" suppressHydrationWarning>
			<head>
				<HeadContent />
				{/* 首屏前应用已保存的主题色，避免切换闪烁 */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: 仅读取本地主题键，无用户输入
					dangerouslySetInnerHTML={{
						__html:
							'try{var a=localStorage.getItem("dam-theme")||"system";document.documentElement.setAttribute("data-theme",a)}catch(e){}',
					}}
				/>
			</head>
			<body className="flex min-h-screen flex-col">
				<Header />
				<main className="flex-1 w-full">{children}</main>
				<Footer />
				<ExternalLinkGuard />
				<ThemeModeSwitcher />
				<BackToTop />
				<TanStackDevtools
					config={{ position: "bottom-right" }}
					plugins={[
						{
							name: "Tanstack Router",
							render: <TanStackRouterDevtoolsPanel />,
						},
						TanStackQueryDevtools,
					]}
				/>
				<Scripts />
			</body>
		</html>
	);
}
