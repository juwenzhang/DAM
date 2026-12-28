import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	deleteProject,
	getPublicProjectById,
	updateProject,
} from "#/modules/projects/application/project.service.server";

function isNotFoundError(error: unknown): boolean {
	return (
		error instanceof Error &&
		(error.message.includes("项目不存在") ||
			error.message.includes("not found"))
	);
}

export const Route = createFileRoute("/api/v1/projects/$id")({
	server: {
		handlers: {
			GET: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				const scopeError = apiKeyScopeError(actor, "projects:read");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) return apiError(400, "invalid_id", "project id is invalid");
				try {
					const project = await getPublicProjectById(id);
					if (!project) {
						return apiError(404, "project_not_found", "project not found");
					}
					return apiJson(
						project,
						actor.kind === "anonymous"
							? {
									cacheControl:
										"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
								}
							: {
									cacheControl: "private, no-store",
									headers: { Vary: "Cookie, Authorization" },
								},
					);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},

			PUT: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "projects:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) return apiError(400, "invalid_id", "project id is invalid");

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
				try {
					const project = await updateProject(id, body, actor);
					return apiJson(project);
				} catch (error) {
					if (isNotFoundError(error)) {
						return apiError(404, "project_not_found", "project not found");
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
				const scopeError = apiKeyScopeError(actor, "projects:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) return apiError(400, "invalid_id", "project id is invalid");
				try {
					const deleted = await deleteProject(id, actor);
					if (!deleted) {
						return apiError(404, "project_not_found", "project not found");
					}
					return apiJson({ id, deleted: true });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
