import { createFileRoute } from "@tanstack/react-router";
import { McpSuitePage } from "#/features/projects/components/mcp/suite-page";
import { profileFromMatches } from "#/features/site/root-data";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/projects/mcp/vector")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.mcp_suite_vector_meta_title(),
			description: m.mcp_suite_vector_meta_description(),
			path: "/projects/mcp/vector",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/projects" },
					{ name: m.mcp_market_title(), path: "/projects/mcp" },
					{
						name: m.mcp_market_vector_title(),
						path: "/projects/mcp/vector",
					},
				]),
				jsonLdCollectionPage(
					{
						name: m.mcp_market_vector_title(),
						description: m.mcp_suite_vector_meta_description(),
						path: "/projects/mcp/vector",
					},
					profile,
				),
			],
		});
	},
	component: () => <McpSuitePage suite="vector" />,
});
