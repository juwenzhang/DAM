import { type Actor, isSignedInActor } from "#/modules/auth/contracts/actor";
import type { Viewer } from "#/modules/auth/contracts/viewer";
import type { McpRoleName } from "#/modules/mcp/contracts/permissions";
import { resolveUserPermissions } from "#/modules/mcp/contracts/permissions";
import type { McpViewerCapabilities } from "#/modules/mcp/contracts/types";
import { getPrisma } from "#/server/db/prisma.server";

async function readMcpCapabilities(input: {
	signedIn: boolean;
	isOwner: boolean;
	githubId: string | null;
}): Promise<McpViewerCapabilities> {
	if (!input.signedIn || !input.githubId) {
		return {
			signedIn: false,
			isOwner: false,
			role: null,
			permissions: [],
			active: true,
		};
	}
	let permissionsRecord: unknown = [];
	let active = true;
	try {
		const prisma = getPrisma();
		const user = await prisma.mcpUser.findUnique({
			where: { githubId: input.githubId },
			select: { permissions: true, active: true },
		});
		if (user) {
			permissionsRecord = user.permissions;
			active = user.active;
		}
	} catch {
		// 权限读取失败时按只读兜底，不影响文章阅读
	}
	const role: McpRoleName = input.isOwner ? "owner" : "standard";
	return {
		signedIn: true,
		isOwner: input.isOwner,
		role,
		permissions: resolveUserPermissions({
			role,
			permissions: permissionsRecord,
		}),
		active,
	};
}

/**
 * 首页 / 文章页 / 工作台展示用的当前登录用户 MCP 权限能力。
 * 只读，不产生数据库写入；读取失败时按只读兜底。
 */
export async function getViewerMcpCapabilities(
	viewer: Viewer,
): Promise<McpViewerCapabilities> {
	return readMcpCapabilities({
		signedIn: viewer.signedIn,
		isOwner: viewer.isOwner,
		githubId: viewer.userId,
	});
}

export async function getActorMcpCapabilities(
	actor: Actor,
): Promise<McpViewerCapabilities> {
	return readMcpCapabilities({
		signedIn: isSignedInActor(actor),
		isOwner: actor.isOwner,
		githubId: actor.identityId ?? null,
	});
}
