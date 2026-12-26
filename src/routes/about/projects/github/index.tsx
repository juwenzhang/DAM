import { createFileRoute } from "@tanstack/react-router";
import { Activity, CalendarDays, Star } from "lucide-react";
import { useState } from "react";
import { Ornament } from "#/components/decor";
import { ProjectsSkeleton } from "#/components/layout/RouteStates";
import { StatStrip } from "#/components/layout/StatStrip";
import { type Messages, useM } from "#/lib/locale";
import { jsonLdBreadcrumb, jsonLdItemList, pageHead } from "#/lib/seo";
import {
	getGithubOverview,
	getProjectRepos,
} from "#/modules/github/web/functions";
import { LanguageChart } from "#/modules/projects/web/components/language-chart";
import {
	formatMonth,
	localizedProjectDescription,
	ProjectCard,
} from "#/modules/projects/web/components/project-components";
import { m } from "#/paraglide/messages";
import { getLocale } from "#/paraglide/runtime";

type SortBy = "active" | "created" | "stars";

function getSortLabel(sortBy: SortBy, t: Messages): string {
	switch (sortBy) {
		case "active":
			return t.projects_sort_label_active();
		case "created":
			return t.projects_sort_label_created();
		case "stars":
			return t.projects_sort_label_stars();
	}
}

export const Route = createFileRoute("/about/projects/github/")({
	head: ({ loaderData }) => {
		const locale = getLocale();
		const repos = loaderData?.repos ?? [];
		const repoCount = loaderData?.overview.repoCount ?? repos.length;
		const separator = locale === "en" ? ", " : "、";
		const names = repos
			.slice(0, 4)
			.map((repo) => repo.title)
			.join(separator);
		return pageHead({
			title: m.projects_github_meta_title(),
			description: m.projects_github_meta_description({
				count: `${repoCount}`,
				names: names ? `, ${names}` : "",
			}),
			path: "/about/projects/github",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/about/projects" },
					{ name: "GitHub", path: "/about/projects/github" },
				]),
				jsonLdItemList(
					m.projects_item_list_name(),
					repos.map((repo) => ({
						name: repo.title,
						path: `/about/projects/github/${repo.owner}/${repo.repo}`,
						description: localizedProjectDescription(repo, locale),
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
	const m = useM();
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
		{
			label: m.projects_stat_collection(),
			value: `${repos.length}`,
			icon: "folder-project",
		},
		{
			label: m.projects_stat_all_repos(),
			value: `${overview.repoCount}`,
			icon: "folder-github",
		},
		{
			label: m.projects_stat_total_stars(),
			value: `${overview.totalStars}`,
			icon: "rocket",
		},
		{
			label: m.projects_stat_languages(),
			value: `${overview.languageStats.length}`,
			icon: "folder-i18n",
		},
		{
			label: m.projects_stat_latest_active(),
			value: latestActive ? formatMonth(latestActive) : "—",
			icon: "folder-event",
		},
	];

	return (
		<>
			<StatStrip items={stats} delay={140} />

			<section
				aria-label={m.projects_language_usage_title()}
				className="rise-in mt-6"
			>
				<div className="island-shell hud-corners rounded-2xl p-5 md:p-6">
					<h2 className="display-title text-xl font-bold text-(--ink)">
						{m.projects_language_usage_title()}
					</h2>
					<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
						{m.projects_language_usage_sub()}
					</p>
					<div className="mt-4">
						<LanguageChart stats={overview.languageStats} />
					</div>
				</div>
			</section>

			<Ornament />

			<div
				className="rise-in mt-8 flex flex-wrap items-center justify-between gap-4"
				style={{ animationDelay: "180ms" }}
			>
				<p className="font-mono text-[0.7rem] tracking-[0.16em] text-(--ink-soft) uppercase">
					{getSortLabel(sortBy, m)}
				</p>
				<fieldset className="island-shell m-0 flex items-center gap-1 rounded-full p-1">
					<legend className="sr-only">{m.projects_sort_legend()}</legend>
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
						{m.projects_sort_active()}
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
						{m.projects_sort_created()}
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
						{m.projects_sort_stars()}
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
		</>
	);
}
