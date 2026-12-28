import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { apiErrorFromUnknown } from "#/modules/auth/application/api-key-actor.server";
import {
	ensurePortfolioRepo,
	githubCacheOptions,
	parseGithubLang,
	parseGithubRepoTarget,
	resolveGithubRestActor,
} from "#/modules/github/application/github-rest.server";
import { getProjectReadme } from "#/modules/github/web/functions";

export const Route = createFileRoute(
	"/api/v1/github/repos/$owner/$repo/readme",
)({
	server: {
		handlers: {
			GET: async ({ request, params }) => {
				const resolution = await resolveGithubRestActor(request);
				if (!resolution.ok) return resolution.response;
				const parsed = parseGithubRepoTarget(params);
				if (!parsed.ok) return parsed.response;
				const lang = parseGithubLang(new URL(request.url));
				if (!lang.ok) return lang.response;
				const repoError = await ensurePortfolioRepo(parsed.value);
				if (repoError) return repoError;
				try {
					const readme = await getProjectReadme({
						data: {
							owner: parsed.value.owner,
							repo: parsed.value.repo,
							lang: lang.value,
						},
					});
					if (!readme) {
						return apiError(404, "github_readme_not_found", "README not found");
					}
					return apiJson(readme, githubCacheOptions(resolution.actor));
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
