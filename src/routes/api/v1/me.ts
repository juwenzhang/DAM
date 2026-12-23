import { createFileRoute } from "@tanstack/react-router";
import { resolveApiRequestActor } from "#/modules/auth/application/api-key-actor.server";
import { isSignedInActor } from "#/modules/auth/contracts/actor";
import { apiError, apiJson } from "#/server/http/api-response.server";

export const Route = createFileRoute("/api/v1/me")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				return apiJson({
					authenticated: true,
					actor: {
						kind: actor.kind,
						userId: actor.userId ?? null,
						login: actor.login ?? null,
						name: actor.name ?? null,
						email: actor.email ?? null,
						isOwner: actor.isOwner,
						permissions: actor.permissions,
					},
				});
			},
		},
	},
});
