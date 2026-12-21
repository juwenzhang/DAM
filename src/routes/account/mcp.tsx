import { createFileRoute } from "@tanstack/react-router";
import { AuthGate } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import {
	getMcpAccessOverviewFn,
	listMcpUsersFn,
} from "#/features/blog/mcp/functions";
import { McpTokensPanel } from "#/features/blog/mcp/panel";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/account/mcp")({
	head: () =>
		pageHead({
			title: m.mcp_tokens_meta_title(),
			description: m.mcp_tokens_meta_description(),
			path: "/account/mcp",
			noIndex: true,
		}),
	loader: async () => {
		const overview = await getMcpAccessOverviewFn();
		if (!overview.signedIn || !overview.canManageUsers) {
			return { overview, users: null };
		}
		const usersData = await listMcpUsersFn();
		return {
			overview,
			users: usersData.allowed ? usersData.users : null,
		};
	},
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: McpTokensPage,
});

function McpTokensPage() {
	const m = useM();
	const { overview, users } = Route.useLoaderData();

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.mcp_tokens_kicker()}
				title={m.mcp_tokens_title()}
				sub={m.mcp_tokens_sub()}
			/>
			<div className="mt-10">
				<AuthGate>
					{overview.signedIn ? (
						<McpTokensPanel initial={overview} initialUsers={users} />
					) : null}
				</AuthGate>
			</div>
		</div>
	);
}
