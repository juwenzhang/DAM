/**
 * 统一操作者（Actor）契约：Web Server Function、REST API 与 MCP Tool 共用。
 *
 * - 纯类型与判断函数，不引入任何 server-only 依赖；
 * - `userId` 对应站点 `users.id`，`identityId` 保存外部身份 ID（如 GitHub 用户 ID）；
 * - application service 只接收 Actor，不自行读取 Cookie 或 Bearer Token。
 */

export type ActorKind = "viewer" | "mcp-token" | "api-key" | "anonymous";

export interface Actor {
	kind: ActorKind;
	/** 站点 users.id；未登录 / 尚未落库时为空 */
	userId?: string;
	/** 外部身份 ID（GitHub 用户 ID 等） */
	identityId?: string;
	login?: string;
	email?: string;
	name?: string;
	isOwner: boolean;
	/**
	 * 站点主所有者（环境变量 / 默认配置识别的 luhanxin 本人）。
	 * 通过权限管理提升为站长的用户 isOwner=true 但 isPrimaryOwner=false，
	 * 不可修改个人资料、关于页与作品集等站点个人内容。
	 */
	isPrimaryOwner: boolean;
	permissions: readonly string[];
	requestId?: string;
	/** MCP 令牌 ID（仅 mcp-token） */
	tokenId?: string;
}

export const ANONYMOUS_ACTOR: Actor = Object.freeze({
	kind: "anonymous",
	isOwner: false,
	isPrimaryOwner: false,
	permissions: Object.freeze([]) as readonly string[],
});

export function isSignedInActor(actor: Actor): boolean {
	return (
		actor.kind !== "anonymous" &&
		Boolean(actor.userId || actor.identityId || actor.login)
	);
}

export function hasActorPermission(actor: Actor, permission: string): boolean {
	if (actor.isOwner) return true;
	return (
		actor.permissions.includes("*") || actor.permissions.includes(permission)
	);
}

export class ActorForbiddenError extends Error {
	constructor(message = "仅站点所有者可执行此操作") {
		super(message);
		this.name = "ActorForbiddenError";
	}
}

export function assertSignedInActor(actor: Actor, message = "请先登录"): void {
	if (!isSignedInActor(actor)) {
		throw new ActorForbiddenError(message);
	}
}

export function assertOwnerActor(
	actor: Actor,
	message = "仅站点所有者可执行此操作",
): void {
	assertSignedInActor(actor);
	if (!actor.isOwner) {
		throw new ActorForbiddenError(message);
	}
}

/** 仅站点主所有者（luhanxin 本人）：管理个人资料 / 关于页 / 作品集 */
export function isPrimaryOwnerActor(actor: Actor): boolean {
	return actor.kind !== "anonymous" && actor.isOwner && actor.isPrimaryOwner;
}

export function assertPrimaryOwnerActor(
	actor: Actor,
	message = "仅站点主所有者可执行此操作",
): void {
	assertSignedInActor(actor);
	if (!isPrimaryOwnerActor(actor)) {
		throw new ActorForbiddenError(message);
	}
}

export function assertActorPermission(
	actor: Actor,
	permission: string,
	message?: string,
): void {
	assertSignedInActor(actor);
	if (!hasActorPermission(actor, permission)) {
		throw new ActorForbiddenError(message ?? `缺少权限：${permission}`);
	}
}

/** 要求操作者已关联站点 users.id，并返回该 ID */
export function requireActorUserId(
	actor: Actor,
	message = "当前操作者未关联站点用户",
): string {
	if (!actor.userId) {
		throw new ActorForbiddenError(message);
	}
	return actor.userId;
}

/** 展示用名称：优先 login，其次 name */
export function actorDisplayName(actor: Actor): string | null {
	return actor.login || actor.name || null;
}
