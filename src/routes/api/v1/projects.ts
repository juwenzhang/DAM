import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	createProject,
	getPublicProjects,
} from "#/modules/projects/application/project.service.server";

export const Route = createFileRoute("/api/v1/projects")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const scopeError = apiKeyScopeError(resolution.actor, "projects:read");
				if (scopeError) return scopeError;

				const projects = await getPublicProjects();
				return apiJson(
					{ items: projects, total: projects.length },
					resolution.actor.kind === "anonymous"
						? {
								cacheControl:
									"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
							}
						: {
								cacheControl: "private, no-store",
								headers: { Vary: "Cookie, Authorization" },
							},
				);
			},

			POST: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "projects:write");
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
				try {
					const project = await createProject(body, actor);
					return apiJson(project, { status: 201 });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
