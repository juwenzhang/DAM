import { createFileRoute } from "@tanstack/react-router";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { AccessRequestPanel } from "#/features/blog/mcp/access-request-panel";
import {
	getMcpAccessOverviewFn,
	listMcpAccessRequestsFn,
	listMcpUsersFn,
	listMyMcpRequestsFn,
} from "#/features/blog/mcp/functions";
import type {
	McpAccessRequestView,
	McpUserAdminView,
} from "#/features/blog/mcp/types";
import { pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/account/mcp/permissions")({
	head: () =>
		pageHead({
			title: m.mcp_permissions_meta_title(),
			description: m.mcp_permissions_meta_description(),
			path: "/account/mcp/permissions",
			noIndex: true,
		}),
	loader: async () => {
		const overview = await getMcpAccessOverviewFn();
		if (!overview.signedIn) {
			return {
				overview,
				myRequests: [] as McpAccessRequestView[],
				ownerRequests: null as McpAccessRequestView[] | null,
				users: null as McpUserAdminView[] | null,
			};
		}
		const myData = await listMyMcpRequestsFn();
		const myRequests = myData.signedIn
			? (myData.requests as McpAccessRequestView[])
			: [];
		if (!overview.canManageUsers) {
			return { overview, myRequests, ownerRequests: null, users: null };
		}
		const [usersData, requestsData] = await Promise.all([
			listMcpUsersFn(),
			listMcpAccessRequestsFn(),
		]);
		return {
			overview,
			myRequests,
			ownerRequests: requestsData.allowed
				? (requestsData.requests as McpAccessRequestView[])
				: null,
			users: usersData.allowed ? (usersData.users as McpUserAdminView[]) : null,
		};
	},
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: McpPermissionsPage,
});

function McpPermissionsPage() {
	const { overview, myRequests, ownerRequests, users } = Route.useLoaderData();
	if (!overview.signedIn) return null;
	return (
		<AccessRequestPanel
			isOwner={overview.canManageUsers}
			existingPermissions={overview.user.permissions}
			initialRequests={myRequests}
			initialOwnerRequests={ownerRequests}
			initialUsers={users}
		/>
	);
}
