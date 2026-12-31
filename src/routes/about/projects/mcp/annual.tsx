import { createFileRoute } from "@tanstack/react-router";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { McpSuitePage } from "#/modules/mcp/web/components/suite-page";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/about/projects/mcp/annual")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.mcp_suite_annual_meta_title(),
			description: m.mcp_suite_annual_meta_description(),
			path: "/about/projects/mcp/annual",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/about/projects" },
					{ name: m.mcp_market_title(), path: "/about/projects/mcp" },
					{
						name: m.mcp_market_annual_title(),
						path: "/about/projects/mcp/annual",
					},
				]),
				jsonLdCollectionPage(
					{
						name: m.mcp_market_annual_title(),
						description: m.mcp_suite_annual_meta_description(),
						path: "/about/projects/mcp/annual",
					},
					profile,
				),
			],
		});
	},
	component: () => <McpSuitePage suite="annual" />,
});
