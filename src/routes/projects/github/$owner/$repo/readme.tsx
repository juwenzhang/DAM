import { createFileRoute } from "@tanstack/react-router";
import { ReadmeSkeleton } from "#/components/layout/RouteStates";
import { ReadmeArticle } from "#/features/projects/components";
import { getProjectReadme } from "#/features/projects/server";
import { jsonLdBreadcrumb, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/projects/github/$owner/$repo/readme")({
	head: ({ params }) =>
		pageHead({
			title: `${params.repo} README | GitHub 作品集 | DAM`,
			description: `阅读 ${params.owner}/${params.repo} 的项目 README 文档，了解项目用途、安装方式与使用方法。`,
			path: `/projects/github/${params.owner}/${params.repo}/readme`,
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
	const readme = Route.useLoaderData();

	if (!readme) {
		return (
			<div className="island-shell hud-corners mt-6 rounded-2xl p-10 text-center">
				<p className="display-title text-lg font-bold text-(--ink)">
					暂无 README.md
				</p>
				<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
					该仓库没有 README.md，或 GitHub API 暂时不可用。
				</p>
			</div>
		);
	}

	return <ReadmeArticle readme={readme} />;
}
