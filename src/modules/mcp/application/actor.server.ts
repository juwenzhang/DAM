import { isOwnerIdentity } from "#/modules/auth/application/auth.service.server";
import type { Actor } from "#/modules/auth/contracts/actor";
import type { McpAuthContext } from "#/modules/mcp/contracts/types";

/** 把 MCP Bearer Token 鉴权结果映射为统一 Actor */
export function actorFromMcpAuth(
	auth: McpAuthContext,
	siteUserId?: string | null,
): Actor {
	const owner = auth.user.role === "owner";
	const isPrimaryOwnerIdentity = isOwnerIdentity({
		usernames: [auth.user.githubLogin],
		emails: auth.user.email ? [auth.user.email] : [],
	});
	return {
		kind: "mcp-token",
		userId: siteUserId ?? auth.user.siteUserId ?? undefined,
		identityId: auth.user.githubId,
		login: auth.user.githubLogin,
		email: auth.user.email ?? undefined,
		name: auth.user.name,
		isOwner: owner,
		isPrimaryOwner: owner && isPrimaryOwnerIdentity,
		permissions: auth.permissions,
		tokenId: auth.tokenId,
	};
}
