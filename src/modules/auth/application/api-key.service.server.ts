import {
	type Actor,
	ActorForbiddenError,
	assertSignedInActor,
	isSignedInActor,
	requireActorUserId,
} from "@dam/contracts/auth/actor";
import {
	API_KEY_SCOPES,
	type ApiKeyOverview,
	type ApiKeyScope,
	type ApiKeyView,
	type CreateApiKeyInput,
	type CreateApiKeyResult,
	isApiKeyScope,
	normalizeApiKeyScopes,
	type UpdateApiKeyInput,
} from "@dam/contracts/auth/api-key";
import {
	API_KEY_MAX_TTL_DAYS,
	createApiKeyRecord,
	listApiKeysByUser,
	revokeApiKeyRecord,
	updateApiKeyRecord,
} from "#/modules/auth/infrastructure/api-keys.server";

/** 普通登录用户默认可授予的 API Key scope（不依赖 MCP 授权） */
const DEFAULT_USER_SCOPES = new Set<ApiKeyScope>([
	"posts:read",
	"projects:read",
	"github:read",
	"site:read",
	"experiences:read",
	"share:write",
	"api-keys:read",
	"api-keys:write",
	"notifications:read",
	"notifications:write",
]);

/**
 * API Key Actor 通过 API Key 本身调用管理接口时，必须自身拥有 api-keys:write。
 * 站点管理端（Cookie 登录）按账号身份自行管理，不需要该 scope。
 */
function assertApiKeyCanManageKeys(actor: Actor): void {
	if (
		actor.kind === "api-key" &&
		!actor.permissions.includes("api-keys:write")
	) {
		throw new ActorForbiddenError("缺少权限：api-keys:write");
	}
}

/**
 * 当前 Actor 可授予的 API Key 权限范围：
 * - Cookie 站长：全部 scope；
 * - Cookie 普通用户：默认基础只读 scope + 自身已有 MCP 授权；
 * - API Key Actor：仅限该 Key 自身已拥有的 scope，避免借助 api-keys:write 自我提权。
 */
export function getAllowedApiKeyScopes(actor: Actor): ApiKeyScope[] {
	if (actor.kind === "api-key") {
		return API_KEY_SCOPES.filter((scope) => actor.permissions.includes(scope));
	}
	if (actor.isOwner) return [...API_KEY_SCOPES];
	return API_KEY_SCOPES.filter(
		(scope) =>
			DEFAULT_USER_SCOPES.has(scope) || actor.permissions.includes(scope),
	);
}

function normalizeApiKeyName(value: string): string {
	const name = value.trim();
	if (!name) throw new Error("请填写 API Key 名称");
	if (name.length > 64) throw new Error("API Key 名称最长 64 个字符");
	return name;
}

function validateGrantableScopes(
	actor: Actor,
	rawScopes: readonly string[],
): ApiKeyScope[] {
	const unknown = rawScopes.filter((scope) => !isApiKeyScope(scope));
	if (unknown.length > 0) {
		throw new Error(`未知权限：${unknown.join(", ")}`);
	}
	const scopes = normalizeApiKeyScopes(rawScopes);
	if (scopes.length === 0) throw new Error("请至少选择一项权限");
	const allowed = new Set<ApiKeyScope>(getAllowedApiKeyScopes(actor));
	const forbidden = scopes.filter((scope) => !allowed.has(scope));
	if (forbidden.length > 0) {
		throw new ActorForbiddenError(`当前账号无权授予：${forbidden.join(", ")}`);
	}
	return scopes;
}

export async function getApiKeyOverviewForActor(
	actor: Actor,
): Promise<ApiKeyOverview> {
	if (!isSignedInActor(actor)) {
		return { signedIn: false, keys: [], allowedScopes: [] };
	}
	const allowedScopes = getAllowedApiKeyScopes(actor);
	if (!actor.userId) {
		return { signedIn: true, keys: [], allowedScopes };
	}
	return {
		signedIn: true,
		keys: await listApiKeysByUser(actor.userId),
		allowedScopes,
	};
}

export async function createApiKeyForActor(
	actor: Actor,
	input: CreateApiKeyInput,
): Promise<CreateApiKeyResult> {
	assertSignedInActor(actor, "请先登录后再创建 API Key");
	assertApiKeyCanManageKeys(actor);
	const userId = requireActorUserId(actor);
	const name = normalizeApiKeyName(input.name);
	if (
		!Number.isInteger(input.expiresInDays) ||
		input.expiresInDays < 1 ||
		input.expiresInDays > API_KEY_MAX_TTL_DAYS
	) {
		throw new Error(`有效期必须在 1 到 ${API_KEY_MAX_TTL_DAYS} 天之间`);
	}
	const scopes = validateGrantableScopes(actor, input.scopes);
	return createApiKeyRecord(userId, {
		name,
		scopes,
		expiresInDays: input.expiresInDays,
	});
}

/**
 * 修改当前账号已有 API Key 的名称 / scope（Token 本身不变）。
 * 仅有效 Key 可修改；新增 scope 必须不超过当前操作者可授予范围。
 */
export async function updateApiKeyForActor(
	actor: Actor,
	keyId: string,
	input: UpdateApiKeyInput,
): Promise<ApiKeyView | null> {
	assertSignedInActor(actor, "请先登录");
	assertApiKeyCanManageKeys(actor);
	const userId = requireActorUserId(actor);
	const id = keyId.trim();
	if (!id) throw new Error("无效的 API Key ID");
	const name =
		input.name !== undefined ? normalizeApiKeyName(input.name) : undefined;
	const scopes =
		input.scopes !== undefined
			? validateGrantableScopes(actor, input.scopes)
			: undefined;
	if (name === undefined && scopes === undefined) {
		throw new Error("请至少提供名称或权限中的一项");
	}
	const result = await updateApiKeyRecord(userId, id, { name, scopes });
	if (result.status === "not_found") return null;
	if (result.status === "revoked") {
		throw new Error("已撤销的 API Key 不可修改");
	}
	if (result.status === "expired") {
		throw new Error("已过期的 API Key 不可修改");
	}
	return result.apiKey;
}

export async function revokeApiKeyForActor(
	actor: Actor,
	keyId: string,
): Promise<boolean> {
	assertSignedInActor(actor, "请先登录");
	assertApiKeyCanManageKeys(actor);
	const userId = requireActorUserId(actor);
	return revokeApiKeyRecord(userId, keyId);
}
