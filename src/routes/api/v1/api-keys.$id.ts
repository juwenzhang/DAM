import { isSignedInActor } from "@dam/contracts/auth/actor";
import { API_KEY_SCOPES } from "@dam/contracts/auth/api-key";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
	revokeApiKeyForActor,
	updateApiKeyForActor,
} from "#/modules/auth/application/api-key.service.server";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";

const updateApiKeySchema = z
	.object({
		name: z
			.string()
			.trim()
			.min(1, "请填写 API Key 名称")
			.max(64, "API Key 名称最长 64 个字符")
			.optional(),
		scopes: z
			.array(z.enum(API_KEY_SCOPES))
			.min(1, "请至少选择一项权限")
			.optional(),
	})
	.refine((data) => data.name !== undefined || data.scopes !== undefined, {
		message: "请至少提供名称或权限中的一项",
	});

export const Route = createFileRoute("/api/v1/api-keys/$id")({
	server: {
		handlers: {
			PATCH: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "api-keys:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) return apiError(400, "invalid_id", "api key id is invalid");

				let body: unknown;
				try {
					body = await request.json();
				} catch {
					return apiError(
						400,
						"invalid_json",
						"Request body must be valid JSON",
					);
				}
				const parsed = updateApiKeySchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}
				try {
					const apiKey = await updateApiKeyForActor(actor, id, parsed.data);
					if (!apiKey) {
						return apiError(404, "api_key_not_found", "API key not found");
					}
					return apiJson(
						{ apiKey },
						{
							cacheControl: "private, no-store",
							headers: { Vary: "Cookie, Authorization" },
						},
					);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},

			DELETE: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "api-keys:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) return apiError(400, "invalid_id", "api key id is invalid");
				try {
					const revoked = await revokeApiKeyForActor(actor, id);
					if (!revoked) {
						return apiError(404, "api_key_not_found", "API key not found");
					}
					return apiJson({ id, revoked: true });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
