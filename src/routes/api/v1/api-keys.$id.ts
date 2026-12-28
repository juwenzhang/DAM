import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { revokeApiKeyForActor } from "#/modules/auth/application/api-key.service.server";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";

export const Route = createFileRoute("/api/v1/api-keys/$id")({
	server: {
		handlers: {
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
