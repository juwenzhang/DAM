import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { reorderExperiences } from "#/modules/experience/application/experience.service.server";

const reorderSchema = z.object({
	ids: z.array(z.string().trim().min(1)).min(1),
});

export const Route = createFileRoute("/api/v1/experiences/reorder")({
	server: {
		handlers: {
			POST: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "experiences:write");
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
				const parsed = reorderSchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}
				try {
					const reordered = await reorderExperiences(parsed.data.ids, actor);
					return apiJson({ reordered });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
