import {
	type Actor,
	ActorForbiddenError,
	ANONYMOUS_ACTOR,
	isPrimaryOwnerActor,
} from "@dam/contracts/auth/actor";
import type { Viewer } from "@dam/contracts/auth/viewer";
import { SiteRole } from "@dam/server-kit/generated/prisma/client";
import { getViewer } from "#/modules/auth/application/auth.service.server";
import { getViewerMcpCapabilities } from "#/modules/mcp/application/capabilities.server";
import {
	ensureSiteUser,
	findSiteUser,
} from "#/modules/users/infrastructure/users.server";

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
		// 只有会话身份命中环境变量 / 默认所有者配置才算主所有者；DB 站长角色不算
		isPrimaryOwner: viewer.isPrimaryOwner,
		permissions: options.permissions ?? [],
		requestId: options.requestId,
	};
}

/** 从当前请求 Cookie 解析 Actor；未登录返回匿名 Actor */
export async function getRequestActor(): Promise<Actor> {
	const viewer = await getViewer();
	if (!viewer.signedIn) return ANONYMOUS_ACTOR;
	const [siteUser, capabilities] = await Promise.all([
		ensureSiteUser(viewer).catch((error) => {
			console.warn(
				"[auth] 同步站点用户失败，回退为按 GitHub 身份查询：",
				error instanceof Error ? error.message : error,
			);
			return null;
		}),
		getViewerMcpCapabilities(viewer).catch(() => null),
	]);
	const resolvedUser = siteUser
		? { id: siteUser.id, role: siteUser.role }
		: await findSiteUser(viewer);
	return actorFromViewer(viewer, {
		userId: resolvedUser?.id,
		permissions: capabilities?.permissions ?? [],
		isOwner: viewer.isOwner || resolvedUser?.role === SiteRole.OWNER,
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

/** 要求当前请求为站点主所有者（luhanxin 本人），用于个人资料 / 关于页 / 作品集 */
export async function requirePrimaryOwnerActor(): Promise<Actor> {
	const actor = await getRequestActor();
	if (!isPrimaryOwnerActor(actor)) {
		throw new ActorForbiddenError(
			actor.kind === "anonymous"
				? "请先登录"
				: "仅站点主所有者可编辑个人资料、关于页与作品集",
		);
	}
	return actor;
}
