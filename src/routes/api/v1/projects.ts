import { createFileRoute } from "@tanstack/react-router";
import {
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { getPublicProjects } from "#/modules/projects/application/project.service.server";
import { apiJson } from "#/server/http/api-response.server";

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
		},
	},
});
