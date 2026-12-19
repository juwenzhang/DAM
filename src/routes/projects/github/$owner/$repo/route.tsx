import {
	createFileRoute,
	Link,
	notFound,
	Outlet,
	useLocation,
} from "@tanstack/react-router";
import { ArrowLeft, ExternalLink, GitFork, Star } from "lucide-react";
import {
	ProjectNotFound,
	RepoLayoutSkeleton,
} from "#/components/layout/RouteStates";
import { Badge } from "#/components/ui/badge";
import { Card } from "#/components/ui/card";
import {
	formatMonth,
	resolveTags,
	StarBlock,
	TAG_BADGE_CLASS,
} from "#/features/projects/components";
import {
	getProjectReadmeMeta,
	getProjectRepos,
	type ProjectRepo,
} from "#/features/projects/server";
import { jsonLdSoftwareSourceCode, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/projects/github/$owner/$repo")({
	loader: async ({ params }) => {
		const [repos, readmeMeta] = await Promise.all([
			getProjectRepos(),
			getProjectReadmeMeta({
				data: { owner: params.owner, repo: params.repo, page: 1 },
			}),
		]);
		const repo = repos.find(
			(item) => item.owner === params.owner && item.repo === params.repo,
		);
		if (!repo) throw notFound();
		return { repo, readmeMeta };
	},
	head: ({ loaderData, params }) => {
		const repo = loaderData?.repo;
		if (!repo) {
			return pageHead({
				title: "项目不存在 | DAM",
				description: "该作品可能未收录，或 GitHub 数据暂时不可用。",
				path: `/projects/github/${params.owner}/${params.repo}`,
				noIndex: true,
				canonical: false,
			});
		}
		const stack = resolveTags(repo);
		return pageHead({
			title: `${repo.title} | 作品集 | DAM`,
			description:
				repo.description ||
				`${repo.title}（${repo.fullName}）项目详情：技术栈、活跃度、提交记录与 README 文档。`,
			path: `/projects/github/${params.owner}/${params.repo}`,
			// canonical 由各子路由分别输出，避免父布局与子路由出现多个 canonical
			canonical: false,
			jsonLd: [
				jsonLdSoftwareSourceCode({
					title: repo.title,
					fullName: repo.fullName,
					description: repo.description || `${repo.title} 开源项目`,
					url: repo.url,
					language: repo.language,
					keywords: stack,
					createdAt: repo.createdAt || undefined,
					pushedAt: repo.pushedAt || undefined,
					path: `/projects/github/${params.owner}/${params.repo}`,
				}),
			],
		});
	},
	notFoundComponent: ProjectNotFound,
	pendingComponent: RepoLayoutSkeleton,
	component: RepoLayout,
});

function RepoHeader({ repo }: { repo: ProjectRepo }) {
	const stack = resolveTags(repo);

	return (
		<Card className="feature-card island-shell hud-corners mt-6 rounded-2xl">
			<div className="p-6 md:p-8">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<span className="font-mono text-xs text-(--ink-soft)">
						{formatMonth(repo.createdAt)} — {formatMonth(repo.pushedAt)}
					</span>
					<div className="flex items-center gap-4 font-mono text-xs text-(--ink-soft)">
						<span className="inline-flex items-center gap-1">
							<Star size={13} aria-hidden="true" />
							{repo.stars}
						</span>
						<span className="inline-flex items-center gap-1">
							<GitFork size={13} aria-hidden="true" />
							{repo.forks}
						</span>
					</div>
				</div>

				<h1 className="display-title neon-text mt-4 text-3xl font-bold md:text-4xl">
					{repo.title}
				</h1>
				<p className="mt-2 font-mono text-xs text-(--ink-soft)">
					{repo.fullName}
				</p>
				<p className="mt-4 text-sm leading-7 text-(--ink-soft) md:text-base">
					{repo.description || "暂无简介"}
				</p>

				<StarBlock star={repo.star} />

				<div className="mt-5 flex flex-wrap items-center gap-2 border-t border-(--line) pt-4">
					{stack.map((tech) => (
						<Badge key={tech} variant="outline" className={TAG_BADGE_CLASS}>
							{tech}
						</Badge>
					))}
					<a
						href={repo.url}
						target="_blank"
						rel="noopener noreferrer"
						className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
					>
						GitHub
						<ExternalLink size={12} aria-hidden="true" />
					</a>
				</div>
			</div>
		</Card>
	);
}

const TAB_BASE =
	"inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[0.7rem] no-underline transition-colors";

function RepoLayout() {
	const { repo, readmeMeta } = Route.useLoaderData();
	const { owner, repo: repoName } = Route.useParams();
	const location = useLocation();

	const base = `/projects/github/${owner}/${repoName}`;
	const path = location.pathname.replace(/\/+$/, "");
	const isOverview = path === base;
	const isCode = path === `${base}/code`;
	const isReadme = path === `${base}/readme`;
	const isReadmeZh = path === `${base}/readme-zh`;

	return (
		<div className="mt-6">
			<Link
				to="/projects/github"
				preload="intent"
				className="inline-flex items-center gap-1.5 font-mono text-xs text-(--ink-soft) no-underline transition-colors hover:text-(--sakura)"
			>
				<ArrowLeft size={13} aria-hidden="true" />
				全部作品
			</Link>

			<RepoHeader repo={repo} />

			<nav
				className="island-shell mt-6 inline-flex flex-wrap items-center gap-1 rounded-full p-1"
				aria-label="项目详情导航"
			>
				<Link
					to="/projects/github/$owner/$repo"
					params={{ owner, repo: repoName }}
					preload="intent"
					className={`${TAB_BASE} ${
						isOverview
							? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
							: "border-transparent text-(--ink-soft) hover:text-(--ink)"
					}`}
				>
					概览
				</Link>
				<Link
					to="/projects/github/$owner/$repo/code"
					params={{ owner, repo: repoName }}
					preload="intent"
					className={`${TAB_BASE} ${
						isCode
							? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
							: "border-transparent text-(--ink-soft) hover:text-(--ink)"
					}`}
				>
					代码
				</Link>
				{readmeMeta.defaultFile && (
					<Link
						to="/projects/github/$owner/$repo/readme"
						params={{ owner, repo: repoName }}
						preload="intent"
						className={`${TAB_BASE} ${
							isReadme
								? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
								: "border-transparent text-(--ink-soft) hover:text-(--ink)"
						}`}
					>
						{readmeMeta.defaultFile}
					</Link>
				)}
				{readmeMeta.zhFile && (
					<Link
						to="/projects/github/$owner/$repo/readme-zh"
						params={{ owner, repo: repoName }}
						preload="intent"
						className={`${TAB_BASE} ${
							isReadmeZh
								? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
								: "border-transparent text-(--ink-soft) hover:text-(--ink)"
						}`}
					>
						{readmeMeta.zhFile}
					</Link>
				)}
			</nav>

			<Outlet />
		</div>
	);
}
