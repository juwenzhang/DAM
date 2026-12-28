import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { updateSiteUserRoleForActor } from "#/modules/users/application/user.service.server";

function isNotFoundError(error: unknown): boolean {
	return (
		error instanceof Error &&
		(error.message.includes("用户不存在") ||
			error.message.includes("not found"))
	);
}

export const Route = createFileRoute("/api/v1/users/$id")({
	server: {
		handlers: {
			PATCH: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "users:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) return apiError(400, "invalid_id", "user id is invalid");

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
				const role = (body as Record<string, unknown>).role;
				if (role !== "owner" && role !== "user") {
					return apiError(400, "invalid_body", "role must be owner or user");
				}
				try {
					const user = await updateSiteUserRoleForActor(actor, {
						id,
						role,
					});
					return apiJson(user);
				} catch (error) {
					if (isNotFoundError(error)) {
						return apiError(404, "user_not_found", "user not found");
					}
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
