import { createFileRoute } from "@tanstack/react-router";
import { AuthGate } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { AccessRequestPanel } from "#/features/blog/mcp/access-request-panel";
import {
	getMcpAccessOverviewFn,
	listMcpAccessRequestsFn,
	listMcpUsersFn,
	listMyMcpRequestsFn,
} from "#/features/blog/mcp/functions";
import { McpTokensPanel } from "#/features/blog/mcp/panel";
import type {
	McpAccessRequestView,
	McpUserAdminView,
} from "#/features/blog/mcp/types";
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
		if (!overview.signedIn) {
			return {
				overview,
				users: null,
				myRequests: [] as McpAccessRequestView[],
				ownerRequests: null as McpAccessRequestView[] | null,
			};
		}
		const myData = await listMyMcpRequestsFn();
		const myRequests = myData.signedIn ? myData.requests : [];
		if (!overview.canManageUsers) {
			return {
				overview,
				users: null,
				myRequests: myRequests as McpAccessRequestView[],
				ownerRequests: null,
			};
		}
		const [usersData, requestsData] = await Promise.all([
			listMcpUsersFn(),
			listMcpAccessRequestsFn(),
		]);
		return {
			overview,
			users: usersData.allowed ? usersData.users : null,
			myRequests: myRequests as McpAccessRequestView[],
			ownerRequests: requestsData.allowed
				? (requestsData.requests as McpAccessRequestView[])
				: null,
		};
	},
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: McpTokensPage,
});

function McpTokensPage() {
	const m = useM();
	const { overview, users, myRequests, ownerRequests } = Route.useLoaderData();

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.mcp_tokens_kicker()}
				title={m.mcp_tokens_title()}
				sub={m.mcp_tokens_sub()}
			/>
			<div className="mt-10 space-y-6">
				<AuthGate>
					{overview.signedIn ? (
						<>
							<McpTokensPanel
								initial={overview}
								initialUsers={users as McpUserAdminView[] | null}
							/>
							<AccessRequestPanel
								isOwner={overview.canManageUsers}
								existingPermissions={overview.user.permissions}
								initialRequests={myRequests}
								initialOwnerRequests={ownerRequests}
							/>
						</>
					) : null}
				</AuthGate>
			</div>
		</div>
	);
}
