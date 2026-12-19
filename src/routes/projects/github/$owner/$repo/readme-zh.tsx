import { createFileRoute } from "@tanstack/react-router";
import { ReadmeSkeleton } from "#/components/layout/RouteStates";
import { ReadmeArticle } from "#/features/projects/components";
import {
	getProjectReadme,
	type ProjectReadme,
} from "#/features/projects/server";
import { jsonLdBreadcrumb, pageHead } from "#/lib/seo";

interface ReadmeZhData {
	readme: ProjectReadme | null;
	fallbackNote?: string;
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
					fallbackNote: `该仓库暂无中文 README，已回退显示 ${en.filename}`,
				};
			}
			return { readme: null };
		},
		head: ({ params }) =>
			pageHead({
				title: `${params.repo} 中文 README | GitHub 作品集 | DAM`,
				description: `阅读 ${params.owner}/${params.repo} 的中文 README 文档；若仓库没有中文版则自动回退显示默认 README。`,
				path: `/projects/github/${params.owner}/${params.repo}/readme-zh`,
				jsonLd: [
					jsonLdBreadcrumb([
						{ name: "首页", path: "/" },
						{ name: "作品集", path: "/projects" },
						{ name: "GitHub", path: "/projects/github" },
						{
							name: params.repo,
							path: `/projects/github/${params.owner}/${params.repo}`,
						},
						{
							name: "中文 README",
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
	const { readme, fallbackNote } = Route.useLoaderData();

	if (!readme) {
		return (
			<div className="island-shell hud-corners mt-6 rounded-2xl p-10 text-center">
				<p className="display-title text-lg font-bold text-(--ink)">
					暂无 README-zh.md
				</p>
				<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
					该仓库没有中文 README 或默认 README，或 GitHub API 暂时不可用。
				</p>
			</div>
		);
	}

	return <ReadmeArticle readme={readme} fallbackNote={fallbackNote} />;
}
