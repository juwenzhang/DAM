import { createFileRoute } from "@tanstack/react-router";
import { ReadmeSkeleton } from "#/components/layout/RouteStates";
import { ReadmeArticle } from "#/features/projects/components/project-components";
import { getProjectReadme } from "#/features/projects/github-mcp/server";
import { useM } from "#/lib/locale";
import { jsonLdBreadcrumb, pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/projects/github/$owner/$repo/readme")({
	head: ({ params }) =>
		pageHead({
			title: m.readme_meta_title({ repo: params.repo }),
			description: m.readme_meta_description({
				owner: params.owner,
				repo: params.repo,
			}),
			path: `/projects/github/${params.owner}/${params.repo}/readme`,
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/projects" },
					{ name: "GitHub", path: "/projects/github" },
					{
						name: params.repo,
						path: `/projects/github/${params.owner}/${params.repo}`,
					},
					{
						name: "README",
						path: `/projects/github/${params.owner}/${params.repo}/readme`,
					},
				]),
			],
		}),
	loader: async ({ params }) =>
		getProjectReadme({
			data: { owner: params.owner, repo: params.repo, lang: "en" },
		}),
	pendingComponent: ReadmeSkeleton,
	component: ReadmePage,
});

function ReadmePage() {
	const m = useM();
	const readme = Route.useLoaderData();

	if (!readme) {
		return (
			<div className="island-shell hud-corners mt-6 rounded-2xl p-10 text-center">
				<p className="display-title text-lg font-bold text-(--ink)">
					{m.readme_empty_title()}
				</p>
				<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
					{m.readme_empty_body()}
				</p>
			</div>
		);
	}

	return <ReadmeArticle readme={readme} />;
}
