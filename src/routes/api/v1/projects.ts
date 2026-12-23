import { createFileRoute } from "@tanstack/react-router";
import { getPublicProjects } from "#/modules/projects/application/project.service.server";
import { apiJson } from "#/server/http/api-response.server";

export const Route = createFileRoute("/api/v1/projects")({
	server: {
		handlers: {
			GET: async () => {
				const projects = await getPublicProjects();
				return apiJson(
					{ items: projects, total: projects.length },
					{
						cacheControl:
							"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
					},
				);
			},
		},
	},
});
