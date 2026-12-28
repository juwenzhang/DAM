import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { apiErrorFromUnknown } from "#/modules/auth/application/api-key-actor.server";
import {
	ensurePortfolioRepo,
	githubCacheOptions,
	parseGithubRepoTarget,
	parseGithubSha,
	resolveGithubRestActor,
} from "#/modules/github/application/github-rest.server";
import { getProjectCommit } from "#/modules/github/web/functions";

export const Route = createFileRoute(
	"/api/v1/github/repos/$owner/$repo/commits/$sha",
)({
	server: {
		handlers: {
			GET: async ({ request, params }) => {
				const resolution = await resolveGithubRestActor(request);
				if (!resolution.ok) return resolution.response;
				const parsed = parseGithubRepoTarget(params);
				if (!parsed.ok) return parsed.response;
				const sha = parseGithubSha(params);
				if (!sha.ok) return sha.response;
				const repoError = await ensurePortfolioRepo(parsed.value);
				if (repoError) return repoError;
				try {
					const commit = await getProjectCommit({
						data: {
							owner: parsed.value.owner,
							repo: parsed.value.repo,
							sha: sha.value,
						},
					});
					if (!commit) {
						return apiError(404, "github_commit_not_found", "commit not found");
					}
					return apiJson(commit, githubCacheOptions(resolution.actor));
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
