import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { isSignedInActor } from "#/modules/auth/contracts/actor";
import { markAllNotificationsReadForActor } from "#/modules/notifications/application/notification.service.server";
import { apiError, apiJson } from "#/server/http/api-response.server";

export const Route = createFileRoute("/api/v1/notifications/read-all")({
	server: {
		handlers: {
			POST: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "notifications:write");
				if (scopeError) return scopeError;
				try {
					const updated = await markAllNotificationsReadForActor(actor);
					return apiJson({ updated });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
