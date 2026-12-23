import { createFileRoute } from "@tanstack/react-router";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { pageHead } from "#/lib/seo";
import { getMcpAccessOverviewFn } from "#/modules/mcp/web/functions";
import { McpTokensPanel } from "#/modules/mcp/web/panel";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/account/mcp/tokens")({
	head: () =>
		pageHead({
			title: m.mcp_tokens_meta_title(),
			description: m.mcp_tokens_meta_description(),
			path: "/account/mcp/tokens",
			noIndex: true,
		}),
	loader: async () => getMcpAccessOverviewFn(),
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: McpTokensPage,
});

function McpTokensPage() {
	const overview = Route.useLoaderData();
	if (!overview.signedIn) return null;
	return <McpTokensPanel initial={overview} />;
}
