import { createFileRoute } from "@tanstack/react-router";
import { SITE_URL } from "#/lib/seo";

/**
 * robots.txt：
 * - 放行搜索引擎与 AI 搜索/浏览类爬虫（GEO：让内容可以被检索与引用）
 * - 公开工具（/tools）允许收录；需登录的 /tools/rag、/tools/resume 与 /api/ 接口屏蔽
 * - 指向 sitemap.xml
 */
function buildRobots(): string {
	return [
		"User-agent: *",
		"Allow: /",
		"Disallow: /api/",
		"Disallow: /settings/",
		"Disallow: /account/",
		"Disallow: /blog/new",
		"Disallow: /blog/edit/",
		"Disallow: /tools/rag",
		"Disallow: /tools/resume",
		"",
		"# AI answer / search crawlers (GEO)",
		"User-agent: OAI-SearchBot",
		"User-agent: ChatGPT-User",
		"User-agent: GPTBot",
		"User-agent: ClaudeBot",
		"User-agent: Claude-User",
		"User-agent: anthropic-ai",
		"User-agent: PerplexityBot",
		"User-agent: Perplexity-User",
		"User-agent: Google-Extended",
		"User-agent: Bingbot",
		"User-agent: Applebot-Extended",
		"User-agent: CCBot",
		"Allow: /",
		"Disallow: /api/",
		"Disallow: /settings/",
		"Disallow: /account/",
		"Disallow: /blog/new",
		"Disallow: /blog/edit/",
		"Disallow: /tools/rag",
		"Disallow: /tools/resume",
		"",
		`Sitemap: ${SITE_URL}/sitemap.xml`,
		"",
	].join("\n");
}

export const Route = createFileRoute("/robots.txt")({
	server: {
		handlers: {
			GET: () =>
				new Response(buildRobots(), {
					status: 200,
					headers: {
						"Content-Type": "text/plain; charset=utf-8",
						"Cache-Control": "public, max-age=3600, s-maxage=86400",
					},
				}),
		},
	},
});
