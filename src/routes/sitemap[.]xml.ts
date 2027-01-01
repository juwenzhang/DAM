import { ANONYMOUS_ACTOR } from "@dam/contracts/auth/actor";
import { createFileRoute } from "@tanstack/react-router";
import { SITE_URL } from "#/lib/seo";
import { listBlogPosts } from "#/modules/blog/application/post-query.service.server";
import { getPublicProjects } from "#/modules/projects/application/project.service.server";

interface SitemapEntry {
	path: string;
	lastmod?: string;
	changefreq: string;
	priority: string;
}

async function readPostDates(): Promise<Array<{ slug: string; date: string }>> {
	const posts = await listBlogPosts(ANONYMOUS_ACTOR);
	return posts.map((post) => ({
		slug: post.slug,
		date: post.date,
	}));
}

function escapeXml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&apos;");
}

async function buildSitemap(): Promise<string> {
	const [posts, projects] = await Promise.all([
		readPostDates(),
		getPublicProjects(),
	]);

	const entries: SitemapEntry[] = [
		{ path: "/", changefreq: "weekly", priority: "1.0" },
		{ path: "/blog", changefreq: "weekly", priority: "0.9" },
		{ path: "/blog/annual", changefreq: "weekly", priority: "0.8" },
		{ path: "/about/projects/github", changefreq: "weekly", priority: "0.9" },
		{ path: "/about/projects/mcp", changefreq: "weekly", priority: "0.8" },
		{ path: "/about/projects/mcp/blog", changefreq: "weekly", priority: "0.8" },
		{
			path: "/about/projects/mcp/annual",
			changefreq: "weekly",
			priority: "0.8",
		},
		{
			path: "/about/projects/mcp/resume",
			changefreq: "weekly",
			priority: "0.8",
		},
		{
			path: "/about/projects/mcp/announcements",
			changefreq: "weekly",
			priority: "0.8",
		},
		{
			path: "/about/projects/mcp/github",
			changefreq: "weekly",
			priority: "0.8",
		},
		{
			path: "/about/projects/mcp/database",
			changefreq: "weekly",
			priority: "0.8",
		},
		{ path: "/about/projects/mcp/mq", changefreq: "weekly", priority: "0.8" },
		{
			path: "/about/projects/mcp/vector",
			changefreq: "weekly",
			priority: "0.8",
		},
		{
			path: "/about/projects/mcp/register-config",
			changefreq: "weekly",
			priority: "0.8",
		},
		{
			path: "/about/projects/material-icons",
			changefreq: "monthly",
			priority: "0.7",
		},
		{
			path: "/about/experience",
			changefreq: "monthly",
			priority: "0.8",
		},
		{ path: "/about", changefreq: "monthly", priority: "0.8" },
		{ path: "/tools", changefreq: "weekly", priority: "0.8" },
		{ path: "/tools/resume", changefreq: "monthly", priority: "0.7" },
		...posts.map((post) => ({
			path: `/blog/${post.slug}`,
			lastmod: post.date || undefined,
			changefreq: "monthly",
			priority: "0.8",
		})),
		...projects
			.filter((seed) => seed.featured !== false)
			.map((seed) => ({
				path: `/about/projects/github/${seed.owner}/${seed.repo}`,
				changefreq: "weekly",
				priority: "0.7",
			})),
	];

	const urls = entries
		.map((entry) => {
			const loc = escapeXml(`${SITE_URL}${entry.path}`);
			const lastmod = entry.lastmod
				? `\n    <lastmod>${escapeXml(entry.lastmod)}</lastmod>`
				: "";
			return `  <url>\n    <loc>${loc}</loc>${lastmod}\n    <changefreq>${entry.changefreq}</changefreq>\n    <priority>${entry.priority}</priority>\n  </url>`;
		})
		.join("\n");

	return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: async () =>
				new Response(await buildSitemap(), {
					status: 200,
					headers: {
						"Content-Type": "application/xml; charset=utf-8",
						"Cache-Control": "public, max-age=3600, s-maxage=86400",
					},
				}),
		},
	},
});
