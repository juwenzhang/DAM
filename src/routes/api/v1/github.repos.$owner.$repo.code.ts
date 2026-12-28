import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { apiErrorFromUnknown } from "#/modules/auth/application/api-key-actor.server";
import {
	ensurePortfolioRepo,
	githubCacheOptions,
	parseGithubCodePath,
	parseGithubRepoTarget,
	resolveGithubRestActor,
} from "#/modules/github/application/github-rest.server";
import { getProjectCode } from "#/modules/github/web/functions";

export const Route = createFileRoute("/api/v1/github/repos/$owner/$repo/code")({
	server: {
		handlers: {
			GET: async ({ request, params }) => {
				const resolution = await resolveGithubRestActor(request);
				if (!resolution.ok) return resolution.response;
				const parsed = parseGithubRepoTarget(params);
				if (!parsed.ok) return parsed.response;
				const path = parseGithubCodePath(new URL(request.url));
				if (!path.ok) return path.response;
				const repoError = await ensurePortfolioRepo(parsed.value);
				if (repoError) return repoError;
				try {
					const code = await getProjectCode({
						data: {
							owner: parsed.value.owner,
							repo: parsed.value.repo,
							path: path.value,
						},
					});
					if (!code) {
						return apiError(404, "github_path_not_found", "path not found");
					}
					return apiJson(code, githubCacheOptions(resolution.actor));
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
