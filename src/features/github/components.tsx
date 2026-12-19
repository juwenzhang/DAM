import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { cn } from "#/lib/utils";
import {
	type GithubActivity,
	getGithubActivity,
	getGithubContributions,
	getGithubProfile,
} from "./server";

const STALE_TIME = 1000 * 60 * 30;

/** GitHub 实时统计条：拉取失败时回退静态值 */
export function GithubStatsStrip() {
	const query = useQuery({
		queryKey: ["github", "profile"],
		queryFn: () => getGithubProfile(),
		staleTime: STALE_TIME,
		retry: 1,
	});

	const profile = query.data;
	const items = [
		["坐标", "北京"],
		["学校", "重庆邮电大学"],
		["公开仓库", profile ? `${profile.publicRepos}` : "130"],
		["关注者", profile ? `${profile.followers}` : "45"],
	] as const;

	return (
		<section className="rise-in island-shell hud-corners mt-14 rounded-xl px-6 py-5">
			<dl
				className="grid grid-cols-2 gap-5"
				style={{
					gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
				}}
			>
				{items.map(([label, value]) => (
					<div key={label}>
						<dt className="font-mono text-[0.7rem] tracking-[0.16em] text-(--ink-soft) uppercase">
							{label}
						</dt>
						<dd className="mt-1.5 font-mono text-xs text-(--blush)">
							{query.isPending && !profile ? (
								<span
									aria-hidden="true"
									className="skeleton block h-3 w-12 rounded-full"
								/>
							) : (
								value
							)}
						</dd>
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

	return (
		<div className="island-shell hud-corners mt-8 rounded-2xl p-6">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 className="island-kicker">Activity</h2>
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
					{year} 年活动图暂时拉取不到 {"//"} 稍后再试
				</p>
			) : (
				<>
					<HeatmapGrid days={contributions.data} />
					<div className="mt-3 flex items-center justify-between gap-3">
						<span className="font-mono text-xs text-(--ink-soft)">
							{contributions.data.reduce((sum, day) => sum + day.count, 0)}{" "}
							contributions
						</span>
						<span className="flex items-center gap-1.5">
							<span className="font-mono text-[0.7rem] text-(--ink-soft)">
								Less
							</span>
							{LEVEL_BG.map((bg) => (
								<span
									key={bg}
									className="h-2.5 w-2.5 rounded-[2px]"
									style={{ background: bg }}
								/>
							))}
							<span className="font-mono text-[0.7rem] text-(--ink-soft)">
								More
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
	const firstWeekday = new Date(`${days[0].date}T00:00:00Z`).getUTCDay();

	return (
		<div
			className="mt-5 grid grid-flow-col grid-rows-7 gap-0.75 overflow-x-auto pb-6"
			role="img"
			aria-label="GitHub 活动图"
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
						className="block h-2.5 w-2.5 rounded-[2px]"
						style={{ background: LEVEL_BG[Math.min(day.level, 4)] }}
					/>
					<span className="pointer-events-none absolute top-full left-1/2 z-10 mt-1.5 hidden -translate-x-1/2 rounded-md border border-(--chip-line) bg-(--panel-strong) px-2 py-1 font-mono text-[0.66rem] whitespace-nowrap text-(--ink) group-hover:block">
						{day.date} · {day.count} 次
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
	return (
		<div className="mt-5 border-t border-(--line) pt-4">
			<h3 className="island-kicker">Recent</h3>
			{query.isPending ? (
				<p className="mt-3 font-mono text-xs text-(--ink-soft)">···</p>
			) : !query.data || query.data.repos.length === 0 ? (
				<p className="mt-3 font-mono text-xs text-(--ink-soft)">
					暂无公开活动数据
				</p>
			) : (
				<div className="mt-3 flex flex-wrap gap-2">
					{query.data.repos.map((repo) => (
						<a
							key={repo.url}
							href={repo.url}
							target="_blank"
							rel="noopener noreferrer"
							className="rounded-full border border-(--chip-line) bg-(--chip-bg) px-3 py-1 font-mono text-[0.7rem] text-(--ink-soft) no-underline transition-colors hover:text-(--sakura)"
						>
							{repo.name} ×{repo.count}
						</a>
					))}
					{query.data.orgs.map((org) => (
						<span
							key={org}
							className="rounded-full border border-(--line) px-3 py-1 font-mono text-[0.7rem] text-(--ink-soft)"
						>
							@{org}
						</span>
					))}
				</div>
			)}
		</div>
	);
}
