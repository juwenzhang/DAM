import type { RagAnalytics } from "@dam/contracts/knowledge/knowledge";
import { AlertCircle, Gauge, Loader2, RefreshCw, Sparkles } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useM } from "#/lib/locale";
import { getWorkspaceAnalyticsFn } from "../functions";
import { EvalPanel } from "./evaluation-panel";
import { errorMessage, wbCardClass, wbGhostButtonClass } from "./shared";

export function AnalyticsPanel({ workspaceId }: { workspaceId: string }) {
	const m = useM();
	const [analytics, setAnalytics] = useState<RagAnalytics | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [view, setView] = useState<"usage" | "eval">("usage");

	const loadAnalytics = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const result = await getWorkspaceAnalyticsFn({
				data: { workspaceId },
			});
			setAnalytics(result);
		} catch (err) {
			setError(errorMessage(err, m.rag_error_generic()));
		} finally {
			setLoading(false);
		}
	}, [workspaceId, m]);

	useEffect(() => {
		void loadAnalytics();
	}, [loadAnalytics]);

	const statCards = analytics
		? [
				{
					label: m.rag_wb_analytics_total(),
					value: String(analytics.totalQueries),
				},
				{
					label: m.rag_wb_analytics_chat_rate(),
					value: `${(analytics.chatUsedRate * 100).toFixed(1)}%`,
				},
				{
					label: m.rag_wb_analytics_no_citation(),
					value: String(analytics.noCitationCount),
				},
				{
					label: m.rag_wb_analytics_avg_latency(),
					value: m.rag_meta_latency({ ms: analytics.avgLatencyMs }),
				},
				{
					label: m.rag_wb_analytics_p95_latency(),
					value: m.rag_meta_latency({ ms: analytics.p95LatencyMs }),
				},
				{
					label: m.rag_wb_analytics_avg_citations(),
					value: analytics.avgCitations.toFixed(2),
				},
			]
		: [];

	const totalModes = analytics
		? analytics.modeCounts.hybrid + analytics.modeCounts.keyword
		: 0;
	const dailyMax = analytics
		? Math.max(1, ...analytics.daily.map((item) => item.count))
		: 1;

	return (
		<div className="h-full overflow-y-auto p-4 md:p-6">
			<div className="mx-auto max-w-5xl space-y-5">
				<header className="flex flex-wrap items-start justify-between gap-3">
					<div>
						<h2 className="display-title text-xl font-bold text-(--ink)">
							{m.rag_wb_analytics_title()}
						</h2>
						<p className="mt-1 max-w-2xl text-xs leading-6 text-(--ink-soft)">
							{m.rag_wb_analytics_desc()}
						</p>
					</div>
					<button
						type="button"
						disabled={loading}
						className={wbGhostButtonClass}
						onClick={() => void loadAnalytics()}
					>
						<RefreshCw
							size={12}
							aria-hidden="true"
							className={loading ? "animate-spin" : undefined}
						/>
						{loading
							? m.rag_wb_analytics_refreshing()
							: m.rag_wb_analytics_refresh()}
					</button>
				</header>

				<div
					className="inline-flex rounded-lg border border-(--chip-line) bg-(--chip-bg) p-0.5"
					role="tablist"
				>
					{[
						{ key: "usage" as const, label: m.rag_wb_eval_tab_usage() },
						{ key: "eval" as const, label: m.rag_wb_eval_tab_eval() },
					].map((tab) => (
						<button
							key={tab.key}
							type="button"
							role="tab"
							aria-selected={view === tab.key}
							onClick={() => setView(tab.key)}
							className={`rounded-md px-3 py-1.5 text-xs transition ${
								view === tab.key
									? "bg-(--sakura)/20 font-medium text-(--ink)"
									: "text-(--ink-soft) hover:text-(--ink)"
							}`}
						>
							{tab.label}
						</button>
					))}
				</div>

				{view === "eval" ? (
					<EvalPanel workspaceId={workspaceId} />
				) : (
					<>
						{error && (
							<p className="flex items-start gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-3 py-2 text-xs leading-5 text-(--sakura-deep)">
								<AlertCircle
									size={13}
									className="mt-0.5 shrink-0"
									aria-hidden="true"
								/>
								{error}
							</p>
						)}

						{loading && !analytics ? (
							<div className="flex items-center justify-center gap-2 py-16 text-xs text-(--ink-soft)">
								<Loader2
									className="animate-spin"
									size={15}
									aria-hidden="true"
								/>
								{m.rag_wb_analytics_loading()}
							</div>
						) : !analytics || analytics.totalQueries === 0 ? (
							<section
								className={`${wbCardClass} flex flex-col items-center justify-center p-10 text-center`}
							>
								<Gauge
									className="text-(--sakura)"
									size={28}
									aria-hidden="true"
								/>
								<h3 className="display-title mt-3 text-base font-bold text-(--ink)">
									{m.rag_wb_analytics_empty_title()}
								</h3>
								<p className="mt-2 max-w-md text-xs leading-6 text-(--ink-soft)">
									{m.rag_wb_analytics_empty_desc()}
								</p>
							</section>
						) : (
							<>
								<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
									{statCards.map((card) => (
										<div
											key={card.label}
											className={`${wbCardClass} px-4 py-3`}
										>
											<p className="text-[0.66rem] text-(--ink-soft)">
												{card.label}
											</p>
											<p className="display-title mt-1 text-xl font-bold text-(--ink)">
												{card.value}
											</p>
										</div>
									))}
								</div>

								<div className="grid gap-5 lg:grid-cols-2">
									<section className={`${wbCardClass} p-4`}>
										<h3 className="display-title text-sm font-bold text-(--ink)">
											{m.rag_wb_analytics_modes()}
										</h3>
										<div className="mt-4 space-y-3">
											{[
												{
													label: m.rag_mode_hybrid(),
													count: analytics.modeCounts.hybrid,
												},
												{
													label: m.rag_mode_keyword(),
													count: analytics.modeCounts.keyword,
												},
											].map((row) => {
												const percent =
													totalModes > 0
														? Math.round((row.count / totalModes) * 100)
														: 0;
												return (
													<div key={row.label}>
														<div className="flex items-center justify-between text-[0.68rem] text-(--ink-soft)">
															<span>{row.label}</span>
															<span className="font-mono">
																{row.count} · {percent}%
															</span>
														</div>
														<div className="mt-1.5 h-2 overflow-hidden rounded-full bg-(--chip-bg)">
															<div
																className="h-full rounded-full bg-(--sakura)/70"
																style={{ width: `${percent}%` }}
															/>
														</div>
													</div>
												);
											})}
										</div>
									</section>

									<section className={`${wbCardClass} p-4`}>
										<h3 className="display-title text-sm font-bold text-(--ink)">
											{m.rag_wb_analytics_daily()}
										</h3>
										<div className="mt-4 flex h-24 items-end gap-1">
											{analytics.daily.map((day) => (
												<div
													key={day.date}
													className="group flex h-full flex-1 flex-col items-center justify-end"
													title={`${day.date}: ${day.count}`}
												>
													<div
														className="w-full rounded-t-sm bg-(--sakura)/60 transition group-hover:bg-(--sakura)"
														style={{
															height: `${Math.max(
																day.count > 0
																	? (day.count / dailyMax) * 100
																	: 2,
															)}%`,
														}}
													/>
												</div>
											))}
										</div>
										<div className="mt-2 flex justify-between font-mono text-[0.58rem] text-(--ink-soft)/70">
											<span>{analytics.daily[0]?.date}</span>
											<span>
												{analytics.daily[analytics.daily.length - 1]?.date}
											</span>
										</div>
									</section>
								</div>

								<div className="grid gap-5 lg:grid-cols-2">
									<section className={`${wbCardClass} p-4`}>
										<h3 className="display-title text-sm font-bold text-(--ink)">
											{m.rag_wb_analytics_top_questions()}
										</h3>
										<ul className="mt-3 space-y-2">
											{analytics.topQuestions.map((item, index) => (
												<li
													key={item.question}
													className="flex items-start gap-2 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-2"
												>
													<span className="font-mono text-[0.62rem] text-(--ink-soft)">
														#{index + 1}
													</span>
													<span className="min-w-0 flex-1 text-xs leading-5 text-(--ink)">
														{item.question}
													</span>
													<span className="shrink-0 font-mono text-[0.6rem] text-(--ink-soft)">
														{m.rag_wb_analytics_count({ count: item.count })}
													</span>
												</li>
											))}
										</ul>
									</section>

									<section className={`${wbCardClass} p-4`}>
										<h3 className="flex items-center gap-1.5 display-title text-sm font-bold text-(--ink)">
											<Sparkles
												size={14}
												aria-hidden="true"
												className="text-(--sakura)"
											/>
											{m.rag_wb_analytics_tuning_title()}
										</h3>
										<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
											{m.rag_wb_analytics_tuning_hint()}
										</p>
										<div className="mt-3 grid grid-cols-2 gap-2 text-[0.68rem] text-(--ink-soft)">
											<p className="rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-2">
												{m.rag_wb_analytics_chat_rate()}:{" "}
												<span className="font-mono text-(--ink)">
													{(analytics.chatUsedRate * 100).toFixed(1)}%
												</span>
											</p>
											<p className="rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-2">
												{m.rag_wb_analytics_no_citation()}:{" "}
												<span className="font-mono text-(--ink)">
													{analytics.noCitationCount}
												</span>
											</p>
										</div>
									</section>
								</div>

								<section className={`${wbCardClass} p-4`}>
									<h3 className="display-title text-sm font-bold text-(--ink)">
										{m.rag_wb_analytics_recent()}
									</h3>
									<div className="mt-3 overflow-x-auto">
										<table className="w-full min-w-[620px] border-collapse text-left text-[0.68rem]">
											<thead>
												<tr className="border-b border-(--chip-line) text-(--ink-soft)">
													<th className="py-2 pr-3 font-medium">
														{m.rag_wb_analytics_question()}
													</th>
													<th className="px-2 py-2 font-medium">
														{m.rag_wb_analytics_mode()}
													</th>
													<th className="px-2 py-2 font-medium">
														{m.rag_wb_analytics_chat_used()}
													</th>
													<th className="px-2 py-2 font-medium">
														{m.rag_wb_analytics_citations()}
													</th>
													<th className="px-2 py-2 font-medium">
														{m.rag_wb_analytics_latency()}
													</th>
													<th className="py-2 pl-2 font-medium">
														{m.rag_wb_analytics_time()}
													</th>
												</tr>
											</thead>
											<tbody>
												{analytics.recent.map((row) => (
													<tr
														key={row.id}
														className="border-b border-(--chip-line)/50 text-(--ink)"
													>
														<td className="max-w-[260px] truncate py-2 pr-3">
															{row.question}
														</td>
														<td className="px-2 py-2 font-mono text-(--ink-soft)">
															{row.retrievalMode === "hybrid"
																? m.rag_mode_hybrid()
																: m.rag_mode_keyword()}
														</td>
														<td className="px-2 py-2">
															{row.chatUsed
																? m.rag_wb_analytics_yes()
																: m.rag_wb_analytics_no()}
														</td>
														<td className="px-2 py-2 font-mono">
															{row.citationsCount}
														</td>
														<td className="px-2 py-2 font-mono">
															{m.rag_meta_latency({ ms: row.latencyMs })}
														</td>
														<td className="py-2 pl-2 font-mono text-(--ink-soft)">
															{new Date(row.createdAt).toLocaleString()}
														</td>
													</tr>
												))}
											</tbody>
										</table>
									</div>
								</section>
							</>
						)}
					</>
				)}
			</div>
		</div>
	);
}
