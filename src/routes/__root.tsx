import { imagekitUrl } from "@dam/domain/media/imagekit-paths";
import { TanStackDevtools } from "@tanstack/react-devtools";
import type { QueryClient } from "@tanstack/react-query";
import {
	createRootRouteWithContext,
	HeadContent,
	Scripts,
	useRouterState,
} from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";
import { useEffect } from "react";
import { BackToTop } from "#/components/layout/BackToTop";
import { ExternalLinkGuard } from "#/components/layout/ExternalLinkGuard";
import { Footer } from "#/components/layout/Footer";
import { Header } from "#/components/layout/Header";
import { ThemeModeSwitcher } from "#/components/layout/ThemeModeSwitcher";
import { PwaProvider } from "#/components/pwa/pwa-context";
import { useLocale } from "#/lib/locale";
import { DEFAULT_OG_IMAGE, SITE_NAME, SITE_URL } from "#/lib/seo";
import { PROFILE } from "#/modules/site/seed/profile.seed";
import { getSiteBootstrapFn } from "#/modules/site/web/functions";
import { SiteContentProvider } from "#/modules/site/web/profile-context";
import { m } from "#/paraglide/messages";
import { getLocale, localizeUrl } from "#/paraglide/runtime";
import TanStackQueryDevtools from "../integrations/tanstack-query/devtools";
import appCss from "../styles.css?url";

interface MyRouterContext {
	queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<MyRouterContext>()({
	loader: async () => getSiteBootstrapFn(),
	beforeLoad: () => {
		if (typeof document !== "undefined") {
			document.documentElement.setAttribute("lang", getLocale());
		}
	},

	head: ({ loaderData }) => {
		const locale = getLocale();
		const profile = loaderData?.profile ?? PROFILE;
		const focus =
			locale === "en" ? profile.focusEn || profile.focus : profile.focus;
		const title = m.site_title({ name: profile.name });
		const description = m.site_description({
			name: profile.name,
			handle: profile.handle,
			focus,
		});
		const ogLocale = locale === "en" ? "en_US" : "zh_CN";

		return {
			meta: [
				{ charSet: "utf-8" },
				{
					name: "viewport",
					content: "width=device-width, initial-scale=1, viewport-fit=cover",
				},
				{ name: "theme-color", content: "#221819" },
				{ name: "application-name", content: SITE_NAME },
				{ name: "mobile-web-app-capable", content: "yes" },
				{ name: "apple-mobile-web-app-capable", content: "yes" },
				{ name: "apple-mobile-web-app-title", content: SITE_NAME },
				{
					name: "apple-mobile-web-app-status-bar-style",
					content: "default",
				},
				{ title },
				{ name: "description", content: description },
				{ name: "author", content: profile.name },
				// Bing Webmaster Tools 站点所有权验证
				{
					name: "msvalidate.01",
					content: "962C7DBBB30BBA6C05933A278B006946",
				},
				{ name: "robots", content: "index, follow" },
				// 默认社交分享标签，子路由会用各自的 title / description / url 覆盖
				{ property: "og:type", content: "website" },
				{ property: "og:site_name", content: SITE_NAME },
				{ property: "og:locale", content: ogLocale },
				{ property: "og:title", content: title },
				{ property: "og:description", content: description },
				{ property: "og:url", content: localizeUrl(SITE_URL, { locale }).href },
				{ property: "og:image", content: DEFAULT_OG_IMAGE },
				{ property: "og:image:width", content: "1200" },
				{ property: "og:image:height", content: "630" },
				{ property: "og:image:alt", content: m.seo_og_image_alt() },
				{ name: "twitter:card", content: "summary_large_image" },
				{ name: "twitter:title", content: title },
				{ name: "twitter:description", content: description },
				{ name: "twitter:image", content: DEFAULT_OG_IMAGE },
				{ name: "twitter:image:alt", content: m.seo_og_image_alt() },
			],
			links: [
				{
					rel: "icon",
					href: imagekitUrl("dam-site/avatar.webp"),
					type: "image/webp",
				},
				{ rel: "manifest", href: "/manifest.webmanifest" },
				{ rel: "apple-touch-icon", href: "/icons/apple-touch-icon.png" },
				{ rel: "preconnect", href: "https://fonts.googleapis.com" },
				{
					rel: "preconnect",
					href: "https://fonts.gstatic.com",
					crossOrigin: "anonymous",
				},
				{ rel: "dns-prefetch", href: "https://cdn.simpleicons.org" },
				{
					rel: "preload",
					as: "image",
					href: imagekitUrl("dam-site/avatar.webp"),
				},
				{ rel: "stylesheet", href: appCss },
			],
		};
	},
	shellComponent: RootDocument,
});

function RootDocument({ children }: { children: React.ReactNode }) {
	const locale = useLocale();
	const siteContent = Route.useLoaderData();
	const pathname = useRouterState({
		select: (state) => state.location.pathname,
	});
	// 工具集里的工具以全屏工作台呈现，不套全站 Header / Footer
	const isToolWorkspace =
		pathname.startsWith("/tools/") && pathname !== "/tools/";

	useEffect(() => {
		document.documentElement.setAttribute("lang", locale);
	}, [locale]);

	return (
		<html lang={locale} suppressHydrationWarning>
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
				<SiteContentProvider value={siteContent}>
					<PwaProvider>
						{!isToolWorkspace && <Header />}
						<main className="w-full flex-1">{children}</main>
						{!isToolWorkspace && <Footer />}
						<ExternalLinkGuard />
						{!isToolWorkspace && <ThemeModeSwitcher />}
						{!isToolWorkspace && <BackToTop />}
					</PwaProvider>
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
				</SiteContentProvider>
				<Scripts />
			</body>
		</html>
	);
}
