import { apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	findPortfolioRepo,
	githubCacheOptions,
	parseGithubRepoTarget,
	resolveGithubRestActor,
} from "#/modules/github/application/github-rest.server";

export const Route = createFileRoute("/api/v1/github/repos/$owner/$repo")({
	server: {
		handlers: {
			GET: async ({ request, params }) => {
				const resolution = await resolveGithubRestActor(request);
				if (!resolution.ok) return resolution.response;
				const parsed = parseGithubRepoTarget(params);
				if (!parsed.ok) return parsed.response;
				const result = await findPortfolioRepo(parsed.value);
				if (!result.ok) return result.response;
				return apiJson(result.value, githubCacheOptions(resolution.actor));
			},
		},
	},
});
