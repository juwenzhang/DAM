import { apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { apiErrorFromUnknown } from "#/modules/auth/application/api-key-actor.server";
import {
	ensurePortfolioRepo,
	githubCacheOptions,
	parseGithubPage,
	parseGithubRepoTarget,
	resolveGithubRestActor,
} from "#/modules/github/application/github-rest.server";
import { getProjectCommits } from "#/modules/github/web/functions";

export const Route = createFileRoute(
	"/api/v1/github/repos/$owner/$repo/commits",
)({
	server: {
		handlers: {
			GET: async ({ request, params }) => {
				const resolution = await resolveGithubRestActor(request);
				if (!resolution.ok) return resolution.response;
				const parsed = parseGithubRepoTarget(params);
				if (!parsed.ok) return parsed.response;
				const page = parseGithubPage(new URL(request.url));
				if (!page.ok) return page.response;
				const repoError = await ensurePortfolioRepo(parsed.value);
				if (repoError) return repoError;
				try {
					const items = await getProjectCommits({
						data: {
							owner: parsed.value.owner,
							repo: parsed.value.repo,
							page: page.value,
						},
					});
					return apiJson(
						{ items, page: page.value },
						githubCacheOptions(resolution.actor),
					);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
