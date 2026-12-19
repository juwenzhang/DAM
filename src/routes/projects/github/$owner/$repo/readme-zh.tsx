import { createFileRoute } from "@tanstack/react-router";
import { ReadmeSkeleton } from "#/components/layout/RouteStates";
import { ReadmeArticle } from "#/features/projects/components/project-components";
import {
	getProjectReadme,
	type ProjectReadme,
} from "#/features/projects/github-mcp/server";
import { useM } from "#/lib/locale";
import { jsonLdBreadcrumb, pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

interface ReadmeZhData {
	readme: ProjectReadme | null;
	fallbackFilename?: string;
}

export const Route = createFileRoute("/projects/github/$owner/$repo/readme-zh")(
	{
		loader: async ({ params }): Promise<ReadmeZhData> => {
			const zh = await getProjectReadme({
				data: { owner: params.owner, repo: params.repo, lang: "zh" },
			});
			if (zh) return { readme: zh };

			// 没有中文 README（README.zh-CN.md / README-zh.md 等）时回退到默认 README
			const en = await getProjectReadme({
				data: { owner: params.owner, repo: params.repo, lang: "en" },
			});
			if (en) {
				return {
					readme: en,
					fallbackFilename: en.filename,
				};
			}
			return { readme: null };
		},
		head: ({ params }) =>
			pageHead({
				title: m.readme_zh_meta_title({ repo: params.repo }),
				description: m.readme_zh_meta_description({
					owner: params.owner,
					repo: params.repo,
				}),
				path: `/projects/github/${params.owner}/${params.repo}/readme-zh`,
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
							name: m.readme_zh_breadcrumb(),
							path: `/projects/github/${params.owner}/${params.repo}/readme-zh`,
						},
					]),
				],
			}),
		pendingComponent: ReadmeSkeleton,
		component: ReadmeZhPage,
	},
);

function ReadmeZhPage() {
	const m = useM();
	const { readme, fallbackFilename } = Route.useLoaderData();

	if (!readme) {
		return (
			<div className="island-shell hud-corners mt-6 rounded-2xl p-10 text-center">
				<p className="display-title text-lg font-bold text-(--ink)">
					{m.readme_zh_empty_title()}
				</p>
				<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
					{m.readme_zh_empty_body()}
				</p>
			</div>
		);
	}

	const fallbackNote = fallbackFilename
		? m.readme_fallback_note({ filename: fallbackFilename })
		: undefined;

	return <ReadmeArticle readme={readme} fallbackNote={fallbackNote} />;
}
