import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { markNotificationReadForActor } from "#/modules/notifications/application/notification.service.server";

export const Route = createFileRoute("/api/v1/notifications/$id")({
	server: {
		handlers: {
			PATCH: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "notifications:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) {
					return apiError(400, "invalid_id", "notification id is invalid");
				}
				try {
					const updated = await markNotificationReadForActor(actor, id);
					if (!updated) {
						return apiError(
							404,
							"notification_not_found",
							"notification not found or already read",
						);
					}
					return apiJson({ id, read: true });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
