import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { listSiteUsersForActor } from "#/modules/users/application/user.service.server";

export const Route = createFileRoute("/api/v1/users")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "users:read");
				if (scopeError) return scopeError;
				try {
					const users = await listSiteUsersForActor(actor);
					return apiJson(
						{ items: users, total: users.length },
						{
							cacheControl: "private, no-store",
							headers: { Vary: "Cookie, Authorization" },
						},
					);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
