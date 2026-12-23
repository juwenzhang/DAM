import { createFileRoute } from "@tanstack/react-router";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { McpSuitePage } from "#/modules/mcp/web/components/suite-page";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/projects/mcp/github")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.mcp_suite_github_meta_title(),
			description: m.mcp_suite_github_meta_description(),
			path: "/projects/mcp/github",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/projects" },
					{ name: m.mcp_market_title(), path: "/projects/mcp" },
					{ name: m.mcp_market_github_title(), path: "/projects/mcp/github" },
				]),
				jsonLdCollectionPage(
					{
						name: m.mcp_market_github_title(),
						description: m.mcp_suite_github_meta_description(),
						path: "/projects/mcp/github",
					},
					profile,
				),
			],
		});
	},
	component: () => <McpSuitePage suite="github" />,
});
