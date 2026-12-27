import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { isSignedInActor } from "#/modules/auth/contracts/actor";
import {
	deleteExperience,
	updateExperience,
} from "#/modules/experience/application/experience.service.server";
import { apiError, apiJson } from "#/server/http/api-response.server";

function isNotFoundError(error: unknown): boolean {
	return error instanceof Error && error.message.includes("经历不存在");
}

export const Route = createFileRoute("/api/v1/experiences/$id")({
	server: {
		handlers: {
			PUT: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "experiences:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) return apiError(400, "invalid_id", "experience id is invalid");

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
				if (!body || typeof body !== "object" || Array.isArray(body)) {
					return apiError(
						400,
						"invalid_body",
						"Request body must be a JSON object",
					);
				}
				try {
					const experience = await updateExperience(id, body, actor);
					return apiJson(experience);
				} catch (error) {
					if (isNotFoundError(error)) {
						return apiError(
							404,
							"experience_not_found",
							"experience not found",
						);
					}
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
				const scopeError = apiKeyScopeError(actor, "experiences:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) return apiError(400, "invalid_id", "experience id is invalid");
				try {
					const deleted = await deleteExperience(id, actor);
					if (!deleted) {
						return apiError(
							404,
							"experience_not_found",
							"experience not found",
						);
					}
					return apiJson({ id, deleted: true });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
