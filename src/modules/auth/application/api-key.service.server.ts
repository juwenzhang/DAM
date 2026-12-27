import {
	type Actor,
	ActorForbiddenError,
	assertSignedInActor,
	isSignedInActor,
	requireActorUserId,
} from "#/modules/auth/contracts/actor";
import {
	API_KEY_SCOPES,
	type ApiKeyOverview,
	type ApiKeyScope,
	type CreateApiKeyInput,
	type CreateApiKeyResult,
	normalizeApiKeyScopes,
} from "#/modules/auth/contracts/api-key";
import {
	API_KEY_MAX_TTL_DAYS,
	createApiKeyRecord,
	listApiKeysByUser,
	revokeApiKeyRecord,
} from "#/modules/auth/infrastructure/api-keys.server";

/** 当前 Actor 可授予的 API Key 权限范围：站长全部，普通用户不能超过自身已有能力 */
export function getAllowedApiKeyScopes(actor: Actor): ApiKeyScope[] {
	if (actor.isOwner) return [...API_KEY_SCOPES];
	return API_KEY_SCOPES.filter(
		(scope) =>
			scope === "posts:read" ||
			scope === "projects:read" ||
			scope === "github:read" ||
			scope === "site:read" ||
			scope === "experiences:read" ||
			scope === "share:write" ||
			scope === "api-keys:read" ||
			scope === "api-keys:write" ||
			scope === "notifications:read" ||
			scope === "notifications:write" ||
			actor.permissions.includes(scope),
	);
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
	const userId = requireActorUserId(actor);
	const name = input.name.trim();
	if (!name) throw new Error("请填写 API Key 名称");
	if (name.length > 64) throw new Error("API Key 名称最长 64 个字符");
	if (
		!Number.isInteger(input.expiresInDays) ||
		input.expiresInDays < 1 ||
		input.expiresInDays > API_KEY_MAX_TTL_DAYS
	) {
		throw new Error(`有效期必须在 1 到 ${API_KEY_MAX_TTL_DAYS} 天之间`);
	}
	const scopes = normalizeApiKeyScopes(input.scopes);
	if (scopes.length === 0) throw new Error("请至少选择一项权限");
	const allowed = new Set<string>(getAllowedApiKeyScopes(actor));
	const forbidden = scopes.filter((scope) => !allowed.has(scope));
	if (forbidden.length > 0) {
		throw new ActorForbiddenError(`当前账号无权授予：${forbidden.join(", ")}`);
	}
	return createApiKeyRecord(userId, {
		name,
		scopes,
		expiresInDays: input.expiresInDays,
	});
}

export async function revokeApiKeyForActor(
	actor: Actor,
	keyId: string,
): Promise<boolean> {
	assertSignedInActor(actor, "请先登录");
	const userId = requireActorUserId(actor);
	return revokeApiKeyRecord(userId, keyId);
}
