import { SiteRole } from "#/generated/prisma/client";
import { getViewer } from "#/modules/auth/application/auth.service.server";
import {
	type Actor,
	ActorForbiddenError,
	ANONYMOUS_ACTOR,
} from "#/modules/auth/contracts/actor";
import type { Viewer } from "#/modules/auth/contracts/viewer";
import { getViewerMcpCapabilities } from "#/modules/mcp/application/capabilities.server";
import { ensureSiteUser } from "#/modules/users/infrastructure/users.server";

/** 把登录态 Viewer 映射为统一 Actor（站点用户 ID + MCP 权限） */
export function actorFromViewer(
	viewer: Viewer,
	options: {
		userId?: string | null;
		permissions?: readonly string[];
		isOwner?: boolean;
		requestId?: string;
	} = {},
): Actor {
	if (!viewer.signedIn) return ANONYMOUS_ACTOR;
	return {
		kind: "viewer",
		userId: options.userId ?? undefined,
		identityId: viewer.userId ?? undefined,
		login: viewer.login ?? viewer.name ?? undefined,
		email: viewer.email ?? undefined,
		name: viewer.name ?? undefined,
		isOwner: options.isOwner ?? viewer.isOwner,
		permissions: options.permissions ?? [],
		requestId: options.requestId,
	};
}

/** 从当前请求 Cookie 解析 Actor；未登录返回匿名 Actor */
export async function getRequestActor(): Promise<Actor> {
	const viewer = await getViewer();
	if (!viewer.signedIn) return ANONYMOUS_ACTOR;
	const [siteUser, capabilities] = await Promise.all([
		ensureSiteUser(viewer).catch(() => null),
		getViewerMcpCapabilities(viewer).catch(() => null),
	]);
	return actorFromViewer(viewer, {
		userId: siteUser?.id,
		permissions: capabilities?.permissions ?? [],
		isOwner: viewer.isOwner || siteUser?.role === SiteRole.OWNER,
	});
}

/** 要求当前请求为站长，返回站长 Actor */
export async function requireOwnerActor(): Promise<Actor> {
	const actor = await getRequestActor();
	if (!(actor.kind !== "anonymous" && actor.isOwner)) {
		throw new ActorForbiddenError(
			actor.kind === "anonymous" ? "请先登录" : "仅站点所有者可执行此操作",
		);
	}
	return actor;
}
