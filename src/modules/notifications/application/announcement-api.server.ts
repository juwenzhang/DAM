import { type Actor, isSignedInActor } from "@dam/contracts/auth/actor";
import type { ApiKeyScope } from "@dam/contracts/auth/api-key";
import { apiError } from "@dam/server-kit/http/api-response.server";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { AnnouncementNotFoundError } from "./announcement.service.server";

export type AnnouncementApiActorResolution =
	| { ok: true; actor: Actor }
	| { ok: false; response: Response };

/**
 * `/api/v1/announcements*` 统一鉴权：
 * 解析 API Key / Cookie Actor，要求已登录并满足全部所需 API Key scope。
 */
export async function resolveAnnouncementApiActor(
	request: Request,
	scopes: ApiKeyScope | readonly ApiKeyScope[],
): Promise<AnnouncementApiActorResolution> {
	const resolution = await resolveApiRequestActor(request);
	if (!resolution.ok) return resolution;
	const actor = resolution.actor;
	if (!isSignedInActor(actor)) {
		return {
			ok: false,
			response: apiError(401, "unauthorized", "Authentication required"),
		};
	}
	const required = Array.isArray(scopes) ? scopes : [scopes];
	for (const scope of required) {
		const scopeError = apiKeyScopeError(actor, scope);
		if (scopeError) return { ok: false, response: scopeError };
	}
	return { ok: true, actor };
}

export function announcementApiError(error: unknown): Response {
	if (error instanceof AnnouncementNotFoundError) {
		return apiError(404, "announcement_not_found", error.message);
	}
	return apiErrorFromUnknown(error);
}

export type JsonObjectResult =
	| { ok: true; body: Record<string, unknown> }
	| { ok: false; response: Response };

/** 读取 JSON 对象请求体；allowEmpty=true 时空请求体视为 {} */
export async function readAnnouncementJsonBody(
	request: Request,
	options: { allowEmpty?: boolean } = {},
): Promise<JsonObjectResult> {
	const raw = await request.text();
	if (!raw.trim()) {
		if (options.allowEmpty) return { ok: true, body: {} };
		return {
			ok: false,
			response: apiError(
				400,
				"invalid_json",
				"Request body must be valid JSON",
			),
		};
	}
	let body: unknown;
	try {
		body = JSON.parse(raw);
	} catch {
		return {
			ok: false,
			response: apiError(
				400,
				"invalid_json",
				"Request body must be valid JSON",
			),
		};
	}
	if (!body || typeof body !== "object" || Array.isArray(body)) {
		return {
			ok: false,
			response: apiError(
				400,
				"invalid_body",
				"Request body must be a JSON object",
			),
		};
	}
	return { ok: true, body: body as Record<string, unknown> };
}
