import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
	createApiKeyForActor,
	getApiKeyOverviewForActor,
} from "#/modules/auth/application/api-key.service.server";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";

const createApiKeySchema = z.object({
	name: z.string().trim().min(1, "请填写 API Key 名称").max(64),
	scopes: z.array(z.string()).min(1, "请至少选择一项权限"),
	expiresInDays: z.number().int().min(1).max(366),
});

export const Route = createFileRoute("/api/v1/api-keys")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "api-keys:read");
				if (scopeError) return scopeError;
				try {
					const overview = await getApiKeyOverviewForActor(actor);
					return apiJson(overview, {
						cacheControl: "private, no-store",
						headers: { Vary: "Cookie, Authorization" },
					});
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},

			POST: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "api-keys:write");
				if (scopeError) return scopeError;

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
				const parsed = createApiKeySchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}
				try {
					const result = await createApiKeyForActor(actor, parsed.data);
					return apiJson(result, { status: 201 });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
