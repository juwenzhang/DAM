import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { MaterialIcon } from "#/components/material-icon";
import { type Messages, useLocale, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import { useSiteProfile } from "#/modules/site/web/profile-context";
import {
	type GithubActivity,
	getGithubActivity,
	getGithubContributions,
	getGithubProfile,
} from "./profile.functions";

const STALE_TIME = 1000 * 60 * 30;

function getProfileStats(
	locale: string,
	m: Messages,
	siteProfile: {
		focus: string;
		focusEn: string;
		school: string;
		schoolEn: string;
	},
) {
	return [
		{
			key: "focus",
			label: m.home_stat_focus(),
			value: locale === "en" ? siteProfile.focusEn : siteProfile.focus,
			icon: "folder-target",
			dynamic: false,
		},
		{
			key: "school",
			label: m.home_stat_school(),
			value: locale === "en" ? siteProfile.schoolEn : siteProfile.school,
			icon: "folder-class",
			dynamic: false,
		},
		{
			key: "repos",
			label: m.home_stat_repos(),
			value: "—",
			icon: "folder-github",
			dynamic: true,
		},
		{
			key: "followers",
			label: m.home_stat_followers(),
			value: "—",
			icon: "folder-views",
			dynamic: true,
		},
	] as const;
}

/** GitHub 实时统计条：拉取失败时显示占位符，不展示硬编码假数据 */
export function GithubStatsStrip() {
	const locale = useLocale();
	const m = useM();
	const siteProfile = useSiteProfile();
	const query = useQuery({
		queryKey: ["github", "profile"],
		queryFn: () => getGithubProfile(),
		staleTime: STALE_TIME,
		retry: 1,
	});

	const profile = query.data;
	const pending = query.isPending && !profile;
	const stats = getProfileStats(locale, m, siteProfile);

	const items = stats.map((item) => ({
		...item,
		value:
			item.key === "repos"
				? profile
					? `${profile.publicRepos}`
					: item.value
				: item.key === "followers"
					? profile
						? `${profile.followers}`
						: item.value
					: item.value,
	}));

	return (
		<section
			aria-label={m.home_stats_aria()}
			className="rise-in island-shell hud-corners mt-14 rounded-2xl p-3 md:p-4"
		>
			<dl className="grid grid-cols-2 gap-2 md:grid-cols-4 md:gap-3">
				{items.map(({ label, value, icon, dynamic }) => (
					<div
						key={label}
						className="group flex min-w-0 items-center gap-3 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-3 transition-colors hover:border-(--chip-line)"
					>
						<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-(--chip-line) bg-(--surface) p-1.5 transition-transform duration-200 group-hover:scale-110">
							<MaterialIcon name={icon} size={24} />
						</span>
						<div className="min-w-0">
							<dt className="font-mono text-[0.66rem] tracking-[0.16em] text-(--ink-soft) uppercase">
								{label}
							</dt>
							<dd className="mt-1 font-mono text-xs leading-5 text-(--blush)">
								{dynamic && pending ? (
									<span
										aria-hidden="true"
										className="skeleton block h-3 w-12 rounded-full"
									/>
								) : (
									value
								)}
							</dd>
						</div>
					</div>
				))}
			</dl>
		</section>
	);
}

const LEVEL_BG = [
	"color-mix(in oklab, var(--sakura) 7%, transparent)",
	"color-mix(in oklab, var(--sakura) 25%, transparent)",
	"color-mix(in oklab, var(--sakura) 45%, transparent)",
	"color-mix(in oklab, var(--sakura) 70%, transparent)",
	"var(--sakura)",
] as const;

interface ContributionDay {
	date: string;
	count: number;
	level: number;
}

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = [CURRENT_YEAR, CURRENT_YEAR - 1, CURRENT_YEAR - 2];

/** GitHub 活动图：年份切换 + hover 显示贡献值 + 最近贡献仓库/组织 */
export function ContributionsHeatmap() {
	const m = useM();
	const [year, setYear] = useState<string>(`${CURRENT_YEAR}`);

	const contributions = useQuery({
		queryKey: ["github", "contributions", year],
		queryFn: () => getGithubContributions({ data: year }),
		staleTime: STALE_TIME,
		retry: 1,
	});

	const activity = useQuery({
		queryKey: ["github", "activity"],
		queryFn: () => getGithubActivity(),
		staleTime: STALE_TIME,
		retry: 1,
	});

	const days = contributions.data ?? [];
	const totalContributions = days.reduce((sum, day) => sum + day.count, 0);
	const activeDays = days.filter((day) => day.count > 0).length;
	const maxDayCount = days.reduce((max, day) => Math.max(max, day.count), 0);

	return (
		<div className="island-shell hud-corners mt-8 rounded-2xl p-5 md:p-6">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex items-center gap-3">
					<span className="flex h-10 w-10 items-center justify-center rounded-xl border border-(--chip-line) bg-(--surface) p-2">
						<MaterialIcon name="folder-github" size={24} />
					</span>
					<div>
						<h2 className="island-kicker">{m.activity_kicker()}</h2>
						<p className="display-title mt-1 text-lg font-bold text-(--ink)">
							{m.activity_heading()}
						</p>
					</div>
				</div>
				<div className="flex items-center gap-1.5">
					{YEARS.map((y) => (
						<button
							key={y}
							type="button"
							aria-pressed={year === `${y}`}
							onClick={() => setYear(`${y}`)}
							className={cn(
								"rounded-full border px-3 py-1 font-mono text-[0.7rem] transition-colors",
								year === `${y}`
									? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
									: "border-transparent text-(--ink-soft) hover:text-(--ink)",
							)}
						>
							{y}
						</button>
					))}
				</div>
			</div>

			{contributions.isPending ? (
				<div aria-busy="true" className="skeleton mt-5 h-40 rounded-xl" />
			) : !contributions.data || contributions.data.length === 0 ? (
				<p className="mt-5 font-mono text-xs text-(--ink-soft)">
					{m.activity_unavailable({ year })}
				</p>
			) : (
				<>
					<dl className="mt-5 grid grid-cols-3 gap-2 md:gap-3">
						{[
							{
								label: m.activity_total(),
								value: `${totalContributions}`,
								icon: "folder-github",
							},
							{
								label: m.activity_active_days(),
								value: `${activeDays}`,
								icon: "folder-event",
							},
							{
								label: m.activity_max_day(),
								value: `${maxDayCount}`,
								icon: "folder-target",
							},
						].map((stat) => (
							<div
								key={stat.label}
								className="flex min-w-0 items-center gap-2.5 rounded-xl border border-(--line) bg-(--chip-bg) px-2.5 py-2.5 md:px-3"
							>
								<MaterialIcon name={stat.icon} size={20} />
								<div className="min-w-0">
									<dt className="font-mono text-[0.56rem] tracking-[0.1em] text-(--ink-soft) uppercase md:text-[0.6rem]">
										{stat.label}
									</dt>
									<dd className="mt-0.5 font-mono text-sm text-(--blush)">
										{stat.value}
									</dd>
								</div>
							</div>
						))}
					</dl>
					<HeatmapGrid days={contributions.data} />
					<div className="mt-3 flex flex-wrap items-center justify-between gap-3">
						<span className="font-mono text-[0.68rem] text-(--ink-soft)">
							{m.activity_hover_hint()}
						</span>
						<span className="flex items-center gap-1.5">
							<span className="font-mono text-[0.7rem] text-(--ink-soft)">
								{m.activity_less()}
							</span>
							{LEVEL_BG.map((bg) => (
								<span
									key={bg}
									className="h-2.5 w-2.5 rounded-[2px]"
									style={{ background: bg }}
								/>
							))}
							<span className="font-mono text-[0.7rem] text-(--ink-soft)">
								{m.activity_more()}
							</span>
						</span>
					</div>
				</>
			)}

			<RecentActivity query={activity} />
		</div>
	);
}

function HeatmapGrid({ days }: { days: ContributionDay[] }) {
	const m = useM();
	const firstWeekday = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();

	return (
		<div
			className="mt-5 grid grid-flow-col grid-rows-7 gap-0.75 overflow-x-auto pb-6"
			role="img"
			aria-label={m.activity_chart_label()}
		>
			{firstWeekday > 0 && (
				<span
					aria-hidden="true"
					style={{ gridColumn: `1 / span ${firstWeekday}` }}
				/>
			)}
			{days.map((day) => (
				<span key={day.date} className="group relative">
					<span
						className="block h-2.5 w-2.5 rounded-[2px] transition-transform duration-150 group-hover:scale-125"
						style={{ background: LEVEL_BG[Math.min(day.level, 4)] }}
					/>
					<span className="pointer-events-none absolute top-full left-1/2 z-10 mt-1.5 hidden -translate-x-1/2 rounded-md border border-(--chip-line) bg-(--panel-strong) px-2 py-1 font-mono text-[0.66rem] whitespace-nowrap text-(--ink) group-hover:block">
						{m.activity_day_tooltip({
							date: day.date,
							count: `${day.count}`,
						})}
					</span>
				</span>
			))}
		</div>
	);
}

function RecentActivity({
	query,
}: {
	query: { isPending: boolean; data?: GithubActivity | null };
}) {
	const m = useM();

	return (
		<div className="mt-5 border-t border-(--line) pt-4">
			<div className="flex items-center gap-2">
				<MaterialIcon name="folder-git" size={16} />
				<h3 className="island-kicker">{m.activity_recent()}</h3>
			</div>
			{query.isPending ? (
				<p className="mt-3 font-mono text-xs text-(--ink-soft)">···</p>
			) : !query.data || query.data.repos.length === 0 ? (
				<p className="mt-3 font-mono text-xs text-(--ink-soft)">
					{m.activity_empty()}
				</p>
			) : (
				<div className="mt-3 flex flex-wrap gap-2">
					{query.data.repos.map((repo) => (
						<a
							key={repo.url}
							href={repo.url}
							target="_blank"
							rel="noopener noreferrer"
							className="inline-flex items-center gap-1.5 rounded-full border border-(--chip-line) bg-(--chip-bg) px-3 py-1 font-mono text-[0.7rem] text-(--ink-soft) no-underline transition-colors hover:border-(--sakura) hover:text-(--sakura)"
						>
							<MaterialIcon name="folder-repository" size={14} />
							{repo.name} <span className="text-(--sakura)">×{repo.count}</span>
						</a>
					))}
					{query.data.orgs.map((org) => (
						<span
							key={org}
							className="inline-flex items-center gap-1.5 rounded-full border border-(--line) px-3 py-1 font-mono text-[0.7rem] text-(--ink-soft)"
						>
							<MaterialIcon name="folder-github" size={14} />@{org}
						</span>
					))}
				</div>
			)}
		</div>
	);
}
