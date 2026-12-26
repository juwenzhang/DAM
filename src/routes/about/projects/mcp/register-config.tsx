import { createFileRoute } from "@tanstack/react-router";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { McpSuitePage } from "#/modules/mcp/web/components/suite-page";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/about/projects/mcp/register-config")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.mcp_suite_register_config_meta_title(),
			description: m.mcp_suite_register_config_meta_description(),
			path: "/about/projects/mcp/register-config",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/about/projects" },
					{ name: m.mcp_market_title(), path: "/about/projects/mcp" },
					{
						name: m.mcp_market_register_config_title(),
						path: "/about/projects/mcp/register-config",
					},
				]),
				jsonLdCollectionPage(
					{
						name: m.mcp_market_register_config_title(),
						description: m.mcp_suite_register_config_meta_description(),
						path: "/about/projects/mcp/register-config",
					},
					profile,
				),
			],
		});
	},
	component: () => <McpSuitePage suite="register-config" />,
});
