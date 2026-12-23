import {
	type Actor,
	assertOwnerActor,
	isSignedInActor,
} from "#/modules/auth/contracts/actor";
import type { McpRoleName } from "#/modules/mcp/contracts/permissions";
import { resolveUserPermissions } from "#/modules/mcp/contracts/permissions";
import type {
	McpAccessOverview,
	McpAccessRequestView,
	McpUserAdminView,
} from "#/modules/mcp/contracts/types";
import {
	createAccessRequest,
	listAccessRequestsForOwner,
	listMyAccessRequests,
	reviewAccessRequest,
} from "#/modules/mcp/infrastructure/requests.server";
import {
	type CreateMcpTokenInput,
	type CreateMcpTokenResult,
	createMcpToken,
	ensureMcpUser,
	listMcpTokens,
	listMcpUsers,
	revokeMcpToken,
	type UpdateMcpUserInput,
	updateMcpUser,
} from "#/modules/mcp/infrastructure/tokens.server";

export async function getMcpAccessOverviewForActor(
	actor: Actor,
): Promise<McpAccessOverview | { signedIn: false }> {
	if (!isSignedInActor(actor)) return { signedIn: false };
	const user = await ensureMcpUser(actor);
	const role: McpRoleName = actor.isOwner ? "owner" : "standard";
	const permissions = resolveUserPermissions({
		role,
		permissions: user.permissions,
	});
	return {
		signedIn: true,
		user: {
			githubLogin: user.githubLogin,
			name: user.name,
			role,
			permissions,
			active: user.active,
		},
		tokens: await listMcpTokens(user),
		canManageUsers: actor.isOwner,
	};
}

export async function createMcpTokenForActor(
	actor: Actor,
	input: CreateMcpTokenInput,
): Promise<CreateMcpTokenResult> {
	return createMcpToken(actor, input);
}

export async function revokeMcpTokenForActor(
	actor: Actor,
	tokenId: string,
): Promise<boolean> {
	return revokeMcpToken(actor, tokenId);
}

export async function listMcpUsersForActor(
	actor: Actor,
): Promise<McpUserAdminView[]> {
	assertOwnerActor(actor, "仅站点所有者可管理 MCP 用户权限");
	return listMcpUsers();
}

export async function updateMcpUserForActor(
	actor: Actor,
	input: UpdateMcpUserInput,
): Promise<Awaited<ReturnType<typeof updateMcpUser>>> {
	assertOwnerActor(actor, "仅站点所有者可管理 MCP 用户权限");
	return updateMcpUser(input, { actorUserId: actor.userId ?? null });
}

export async function createAccessRequestForActor(
	actor: Actor,
	input: { permissions: string[]; reason: string },
): Promise<McpAccessRequestView> {
	return createAccessRequest(actor, input);
}

export async function listMyAccessRequestsForActor(
	actor: Actor,
): Promise<{ signedIn: boolean; requests: McpAccessRequestView[] }> {
	if (!isSignedInActor(actor)) {
		return { signedIn: false, requests: [] };
	}
	if (!actor.userId) {
		return { signedIn: true, requests: [] };
	}
	return {
		signedIn: true,
		requests: await listMyAccessRequests(actor.userId),
	};
}

export async function listAccessRequestsForOwnerActor(
	actor: Actor,
): Promise<McpAccessRequestView[]> {
	assertOwnerActor(actor, "仅站点所有者可查看权限申请");
	return listAccessRequestsForOwner();
}

export async function reviewAccessRequestForActor(
	actor: Actor,
	input: { id: string; action: "approve" | "reject"; note?: string },
): Promise<McpAccessRequestView> {
	return reviewAccessRequest(actor, input);
}
