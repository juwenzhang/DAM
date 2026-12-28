import { apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { apiErrorFromUnknown } from "#/modules/auth/application/api-key-actor.server";
import {
	githubCacheOptions,
	resolveGithubRestActor,
} from "#/modules/github/application/github-rest.server";
import { getProjectRepos } from "#/modules/github/web/functions";

export const Route = createFileRoute("/api/v1/github/projects")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveGithubRestActor(request);
				if (!resolution.ok) return resolution.response;
				try {
					const items = await getProjectRepos();
					return apiJson(
						{ items, total: items.length },
						githubCacheOptions(resolution.actor),
					);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
