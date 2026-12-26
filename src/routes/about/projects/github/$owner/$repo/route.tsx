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
import { useLocale, useM } from "#/lib/locale";
import { jsonLdSoftwareSourceCode, pageHead } from "#/lib/seo";
import {
	getProjectReadmeMeta,
	getProjectRepos,
	type ProjectRepo,
} from "#/modules/github/web/functions";
import {
	formatMonth,
	localizedProjectDescription,
	resolveTags,
	StarBlock,
	TAG_BADGE_CLASS,
} from "#/modules/projects/web/components/project-components";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";
import { getLocale } from "#/paraglide/runtime";

export const Route = createFileRoute("/about/projects/github/$owner/$repo")({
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
	head: ({ loaderData, params, matches }) => {
		const repo = loaderData?.repo;
		const profile = profileFromMatches(matches);
		if (!repo) {
			return pageHead({
				title: m.project_repo_not_found_title(),
				description: m.project_not_found_body(),
				path: `/about/projects/github/${params.owner}/${params.repo}`,
				noIndex: true,
				canonical: false,
			});
		}
		const locale = getLocale();
		const description = localizedProjectDescription(repo, locale);
		const stack = resolveTags(repo, locale);
		return pageHead({
			title: m.project_repo_meta_title({ title: repo.title }),
			description:
				description ||
				m.project_repo_meta_description({
					title: repo.title,
					fullName: repo.fullName,
				}),
			path: `/about/projects/github/${params.owner}/${params.repo}`,
			// canonical 由各子路由分别输出，避免父布局与子路由出现多个 canonical
			canonical: false,
			jsonLd: [
				jsonLdSoftwareSourceCode(
					{
						title: repo.title,
						fullName: repo.fullName,
						description:
							description ||
							m.project_repo_open_source_desc({ title: repo.title }),
						url: repo.url,
						language: repo.language,
						keywords: stack,
						createdAt: repo.createdAt || undefined,
						pushedAt: repo.pushedAt || undefined,
						path: `/about/projects/github/${params.owner}/${params.repo}`,
					},
					profile,
				),
			],
		});
	},
	notFoundComponent: ProjectNotFound,
	pendingComponent: RepoLayoutSkeleton,
	component: RepoLayout,
});

function RepoHeader({ repo }: { repo: ProjectRepo }) {
	const m = useM();
	const locale = useLocale();
	const stack = resolveTags(repo, locale);
	const description = localizedProjectDescription(repo, locale);

	return (
		<Card className="feature-card island-shell hud-corners mt-6 rounded-2xl">
			<div className="p-6 md:p-8">
				{repo.coverImage && (
					<div className="mb-6 aspect-[1200/630] overflow-hidden rounded-xl border border-(--line) bg-(--void-deep)">
						<img
							src={repo.coverImage}
							alt={`${repo.title} cover`}
							width={1200}
							height={630}
							loading="eager"
							decoding="sync"
							className="h-full w-full object-cover"
						/>
					</div>
				)}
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
					{description || m.common_no_description()}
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
	const m = useM();
	const { repo, readmeMeta } = Route.useLoaderData();
	const { owner, repo: repoName } = Route.useParams();
	const location = useLocation();

	const base = `/about/projects/github/${owner}/${repoName}`;
	const path = location.pathname.replace(/\/+$/, "");
	const isOverview = path === base;
	const isCode = path === `${base}/code`;
	const isReadme = path === `${base}/readme`;
	const isReadmeZh = path === `${base}/readme-zh`;

	return (
		<div className="mt-6">
			<Link
				to="/about/projects/github"
				preload="intent"
				className="inline-flex items-center gap-1.5 font-mono text-xs text-(--ink-soft) no-underline transition-colors hover:text-(--sakura)"
			>
				<ArrowLeft size={13} aria-hidden="true" />
				{m.project_all_back()}
			</Link>

			<RepoHeader repo={repo} />

			<nav
				className="island-shell mt-6 inline-flex flex-wrap items-center gap-1 rounded-full p-1"
				aria-label={m.project_detail_nav_aria()}
			>
				<Link
					to="/about/projects/github/$owner/$repo"
					params={{ owner, repo: repoName }}
					preload="intent"
					className={`${TAB_BASE} ${
						isOverview
							? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
							: "border-transparent text-(--ink-soft) hover:text-(--ink)"
					}`}
				>
					{m.project_tab_overview()}
				</Link>
				<Link
					to="/about/projects/github/$owner/$repo/code"
					params={{ owner, repo: repoName }}
					preload="intent"
					className={`${TAB_BASE} ${
						isCode
							? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
							: "border-transparent text-(--ink-soft) hover:text-(--ink)"
					}`}
				>
					{m.project_tab_code()}
				</Link>
				{readmeMeta.defaultFile && (
					<Link
						to="/about/projects/github/$owner/$repo/readme"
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
						to="/about/projects/github/$owner/$repo/readme-zh"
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
