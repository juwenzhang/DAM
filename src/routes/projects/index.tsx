import { createFileRoute } from "@tanstack/react-router";
import { Activity, CalendarDays, Star } from "lucide-react";
import { useState } from "react";
import { Ornament } from "#/components/decor";
import { PageHeader } from "#/components/layout/PageHeader";
import { ProjectsSkeleton } from "#/components/layout/RouteStates";
import { StatStrip } from "#/components/layout/StatStrip";
import { formatMonth, ProjectCard } from "#/features/projects/components";
import { LanguageChart } from "#/features/projects/language-chart";
import { McpFloating } from "#/features/projects/mcp-floating";
import { getGithubOverview, getProjectRepos } from "#/features/projects/server";
import { jsonLdBreadcrumb, jsonLdItemList, pageHead } from "#/lib/seo";

type SortBy = "active" | "created" | "stars";

const SORT_LABEL: Record<SortBy, string> = {
	active: "SORTED BY ACTIVITY",
	created: "SORTED BY CREATED",
	stars: "SORTED BY STARS",
};

export const Route = createFileRoute("/projects/")({
	head: ({ loaderData }) => {
		const repos = loaderData?.repos ?? [];
		const repoCount = loaderData?.overview.repoCount ?? repos.length;
		const names = repos
			.slice(0, 4)
			.map((repo) => repo.title)
			.join("、");
		return pageHead({
			title: "作品集 | DAM — luhanxin 的开源项目与作品",
			description: `浏览 luhanxin 的个人与组织开源项目（共 ${repoCount} 个仓库${names ? `，包括 ${names}` : ""}）：技术栈、活跃度、提交记录与 README 文档。`,
			path: "/projects",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "作品集", path: "/projects" },
				]),
				jsonLdItemList(
					"luhanxin 的开源作品集",
					repos.map((repo) => ({
						name: repo.title,
						path: `/projects/${repo.owner}/${repo.repo}`,
						description: repo.description,
					})),
				),
			],
		});
	},
	loader: async () => {
		const [repos, overview] = await Promise.all([
			getProjectRepos(),
			getGithubOverview(),
		]);
		return { repos, overview };
	},
	pendingComponent: ProjectsSkeleton,
	component: ProjectsPage,
});

function ProjectsPage() {
	const { repos, overview } = Route.useLoaderData();
	const [sortBy, setSortBy] = useState<SortBy>("active");

	const sorted = [...repos].sort((a, b) => {
		if (sortBy === "stars") {
			if (b.stars !== a.stars) return b.stars - a.stars;
			return (b.pushedAt || "").localeCompare(a.pushedAt || "");
		}
		const aTime = (sortBy === "active" ? a.pushedAt : a.createdAt) || "";
		const bTime = (sortBy === "active" ? b.pushedAt : b.createdAt) || "";
		return bTime.localeCompare(aTime);
	});

	const latestActive = repos
		.map((repo) => repo.pushedAt)
		.filter(Boolean)
		.sort()
		.pop();

	const stats = [
		["作品集", `${repos.length}`],
		["全部仓库", `${overview.repoCount}`],
		["总 Stars", `${overview.totalStars}`],
		["语言", `${overview.languageStats.length}`],
		["最近活跃", latestActive ? formatMonth(latestActive) : "—"],
	] as const;

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker="Projects"
				title="作品集"
				sub={`${repos.length} SELECTED // ${overview.repoCount} REPOS SYNCED`}
			/>
			<StatStrip items={stats} delay={140} />

			<section aria-label="语言使用占比" className="rise-in mt-6">
				<div className="island-shell hud-corners rounded-2xl p-5 md:p-6">
					<h2 className="display-title text-xl font-bold text-(--ink)">
						语言使用占比
					</h2>
					<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
						{"LANGUAGE USAGE // ALL REPOSITORIES"}
					</p>
					<div className="mt-4">
						<LanguageChart stats={overview.languageStats} />
					</div>
				</div>
			</section>

			<McpFloating />

			<Ornament />

			<div
				className="rise-in mt-8 flex flex-wrap items-center justify-between gap-4"
				style={{ animationDelay: "180ms" }}
			>
				<p className="font-mono text-[0.7rem] tracking-[0.16em] text-(--ink-soft) uppercase">
					{SORT_LABEL[sortBy]}
				</p>
				<fieldset className="island-shell m-0 flex items-center gap-1 rounded-full p-1">
					<legend className="sr-only">排序方式</legend>
					<button
						type="button"
						onClick={() => setSortBy("active")}
						aria-pressed={sortBy === "active"}
						className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[0.7rem] transition-colors ${
							sortBy === "active"
								? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
								: "border-transparent text-(--ink-soft) hover:text-(--ink)"
						}`}
					>
						<Activity size={13} aria-hidden="true" />
						活跃度
					</button>
					<button
						type="button"
						onClick={() => setSortBy("created")}
						aria-pressed={sortBy === "created"}
						className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[0.7rem] transition-colors ${
							sortBy === "created"
								? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
								: "border-transparent text-(--ink-soft) hover:text-(--ink)"
						}`}
					>
						<CalendarDays size={13} aria-hidden="true" />
						创建时间
					</button>
					<button
						type="button"
						onClick={() => setSortBy("stars")}
						aria-pressed={sortBy === "stars"}
						className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[0.7rem] transition-colors ${
							sortBy === "stars"
								? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
								: "border-transparent text-(--ink-soft) hover:text-(--ink)"
						}`}
					>
						<Star size={13} aria-hidden="true" />
						Stars
					</button>
				</fieldset>
			</div>

			<main
				className="rise-in mt-6 grid gap-5 md:grid-cols-2"
				style={{ animationDelay: "220ms" }}
			>
				{sorted.map((project) => (
					<ProjectCard key={project.fullName} project={project} />
				))}
			</main>
		</div>
	);
}
