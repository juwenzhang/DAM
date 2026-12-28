import { type Actor, ActorForbiddenError } from "@dam/contracts/auth/actor";
import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { apiError } from "@dam/server-kit/http/api-response.server";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import {
	API_KEY_PREFIX,
	resolveApiKeyActor,
} from "#/modules/auth/infrastructure/api-keys.server";

export type ApiActorResolution =
	| { ok: true; actor: Actor }
	| { ok: false; response: Response };

interface ExtractedApiKey {
	present: boolean;
	key: string | null;
}

function extractApiKey(request: Request): ExtractedApiKey {
	const authorization = request.headers.get("authorization");
	if (authorization !== null) {
		const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
		return {
			present: true,
			key: match?.[1]?.trim() || null,
		};
	}
	const header = request.headers.get("x-api-key");
	if (header !== null) {
		return { present: true, key: header.trim() || null };
	}
	return { present: false, key: null };
}

function invalidKeyResponse(): Response {
	return apiError(
		401,
		"invalid_api_key",
		"Invalid, expired or revoked API key. Send Authorization: Bearer dam_key_... or X-API-Key.",
		undefined,
		{ "WWW-Authenticate": 'Bearer realm="dam-api"' },
	);
}

/**
 * `/api/v1` 入口 Actor 解析：
 * - 请求携带 Authorization / X-API-Key → 按 API Key 解析（无效直接 401）
 * - 否则回退到 Cookie 登录态（兼容浏览器登录用户）
 */
export async function resolveApiRequestActor(
	request: Request,
): Promise<ApiActorResolution> {
	const limited = await enforceApiRateLimit(request);
	if (limited) return { ok: false, response: limited };

	const extracted = extractApiKey(request);
	if (!extracted.present) {
		return { ok: true, actor: await getRequestActor() };
	}
	if (!extracted.key || !extracted.key.startsWith(API_KEY_PREFIX)) {
		return { ok: false, response: invalidKeyResponse() };
	}
	const actor = await resolveApiKeyActor(extracted.key);
	if (!actor) return { ok: false, response: invalidKeyResponse() };
	return { ok: true, actor };
}

export function apiErrorFromUnknown(error: unknown): Response {
	if (error instanceof ActorForbiddenError) {
		return apiError(403, "forbidden", error.message);
	}
	if (error instanceof Error) {
		return apiError(400, "request_failed", error.message);
	}
	return apiError(500, "internal_error", "Internal server error");
}

/** API Key 请求需要显式 scope（即使账号是站长也按 Key 的 scopes 限制）；Cookie 登录态不受影响 */
export function apiKeyScopeError(actor: Actor, scope: string): Response | null {
	if (actor.kind !== "api-key") return null;
	if (actor.permissions.includes("*") || actor.permissions.includes(scope)) {
		return null;
	}
	return apiError(403, "insufficient_scope", `API key lacks scope: ${scope}`);
}

/** API Key 请求满足任意一个 scope 即可；Cookie 登录态不受影响 */
export function apiKeyAnyScopeError(
	actor: Actor,
	scopes: readonly string[],
): Response | null {
	if (actor.kind !== "api-key") return null;
	if (
		actor.permissions.includes("*") ||
		scopes.some((scope) => actor.permissions.includes(scope))
	) {
		return null;
	}
	return apiError(
		403,
		"insufficient_scope",
		`API key requires one of scopes: ${scopes.join(", ")}`,
	);
}
