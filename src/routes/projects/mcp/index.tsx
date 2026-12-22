import { createFileRoute } from "@tanstack/react-router";
import { McpMarketPage } from "#/features/projects/components/mcp/market-page";
import { profileFromMatches } from "#/features/site/root-data";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/projects/mcp/")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.mcp_market_meta_title(),
			description: m.mcp_market_meta_description(),
			path: "/projects/mcp",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/projects" },
					{ name: m.mcp_market_title(), path: "/projects/mcp" },
				]),
				jsonLdCollectionPage(
					{
						name: m.mcp_market_title(),
						description: m.mcp_market_meta_description(),
						path: "/projects/mcp",
					},
					profile,
				),
			],
		});
	},
	component: McpMarketPage,
});
