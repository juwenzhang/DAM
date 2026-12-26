import { createFileRoute } from "@tanstack/react-router";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { McpMarketPage } from "#/modules/mcp/web/components/market-page";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/about/projects/mcp/")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.mcp_market_meta_title(),
			description: m.mcp_market_meta_description(),
			path: "/about/projects/mcp",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/about/projects" },
					{ name: m.mcp_market_title(), path: "/about/projects/mcp" },
				]),
				jsonLdCollectionPage(
					{
						name: m.mcp_market_title(),
						description: m.mcp_market_meta_description(),
						path: "/about/projects/mcp",
					},
					profile,
				),
			],
		});
	},
	component: McpMarketPage,
});
