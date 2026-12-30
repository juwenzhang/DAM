import type {
	KnowledgeScope,
	RagEvalCaseResult,
	RagEvalCaseView,
	RagEvalOverview,
	RagEvalRunParams,
	RagEvalRunSummary,
} from "@dam/contracts/knowledge/knowledge";
import {
	RAG_EVAL_MAX_CASES_PER_RUN,
	RAG_EVAL_TOP_K_MAX,
	RAG_EVAL_TOP_K_MIN,
} from "@dam/contracts/knowledge/knowledge";
import {
	AlertCircle,
	Loader2,
	Play,
	Plus,
	RefreshCw,
	Trash2,
} from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useM } from "#/lib/locale";
import {
	createRagEvalCaseFn,
	deleteRagEvalCaseFn,
	deleteRagEvalRunFn,
	getRagEvalOverviewFn,
	runRagEvalFn,
} from "../functions";
import {
	errorMessage,
	wbCardClass,
	wbDangerButtonClass,
	wbGhostButtonClass,
	wbInputClass,
	wbPrimaryButtonClass,
} from "./shared";

function formatPercent(value: number): string {
	return `${(value * 100).toFixed(1)}%`;
}

export function EvalPanel({ workspaceId }: { workspaceId: string }) {
	const m = useM();
	const [overview, setOverview] = useState<RagEvalOverview | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const [question, setQuestion] = useState("");
	const [expectedKeywords, setExpectedKeywords] = useState("");
	const [expectedAnswer, setExpectedAnswer] = useState("");
	const [adding, setAdding] = useState(false);

	const [selectedCaseIds, setSelectedCaseIds] = useState<string[]>([]);
	const [runName, setRunName] = useState("");
	const [topK, setTopK] = useState(5);
	const [scope, setScope] = useState<KnowledgeScope>("all");
	const [useRerank, setUseRerank] = useState(true);
	const [useQueryRewrite, setUseQueryRewrite] = useState(true);
	const [running, setRunning] = useState(false);
	const [selectedRunId, setSelectedRunId] = useState<string | null>(null);

	const scopeLabel = useCallback(
		(value: KnowledgeScope): string =>
			value === "platform"
				? m.rag_scope_platform()
				: value === "personal"
					? m.rag_scope_personal()
					: m.rag_scope_all(),
		[m],
	);

	const loadOverview = useCallback(async () => {
		setLoading(true);
		setError(null);
		try {
			const result = await getRagEvalOverviewFn({ data: { workspaceId } });
			setOverview(result);
			setSelectedCaseIds((previous) => {
				const valid = previous.filter((id) =>
					result.cases.some((item) => item.id === id),
				);
				if (valid.length > 0) {
					return valid.slice(0, RAG_EVAL_MAX_CASES_PER_RUN);
				}
				return result.cases
					.slice(0, RAG_EVAL_MAX_CASES_PER_RUN)
					.map((item) => item.id);
			});
		} catch (err) {
			setError(errorMessage(err, m.rag_error_generic()));
		} finally {
			setLoading(false);
		}
	}, [workspaceId, m]);

	useEffect(() => {
		void loadOverview();
	}, [loadOverview]);

	const toggleCase = (caseId: string) => {
		setSelectedCaseIds((previous) => {
			if (previous.includes(caseId)) {
				return previous.filter((id) => id !== caseId);
			}
			if (previous.length >= RAG_EVAL_MAX_CASES_PER_RUN) return previous;
			return [...previous, caseId];
		});
	};

	const handleAddCase = async () => {
		const trimmedQuestion = question.trim();
		if (!trimmedQuestion) {
			setError(m.rag_wb_eval_case_question());
			return;
		}
		setAdding(true);
		setError(null);
		setNotice(null);
		try {
			const created = await createRagEvalCaseFn({
				data: {
					workspaceId,
					question: trimmedQuestion,
					expectedKeywords: expectedKeywords.trim(),
					expectedAnswer: expectedAnswer.trim(),
				},
			});
			setOverview((previous) =>
				previous
					? { ...previous, cases: [...previous.cases, created] }
					: previous,
			);
			setSelectedCaseIds((previous) =>
				previous.length < RAG_EVAL_MAX_CASES_PER_RUN
					? [...previous, created.id]
					: previous,
			);
			setQuestion("");
			setExpectedKeywords("");
			setExpectedAnswer("");
			setNotice(m.rag_wb_eval_case_added());
		} catch (err) {
			setError(errorMessage(err, m.rag_error_generic()));
		} finally {
			setAdding(false);
		}
	};

	const handleDeleteCase = async (item: RagEvalCaseView) => {
		if (!window.confirm(`${m.rag_wb_eval_case_delete()}？`)) return;
		setError(null);
		setNotice(null);
		try {
			const result = await deleteRagEvalCaseFn({
				data: { workspaceId, caseId: item.id },
			});
			if (!result.ok) {
				setError(result.error ?? m.rag_error_generic());
				return;
			}
			setOverview((previous) =>
				previous
					? {
							...previous,
							cases: previous.cases.filter((row) => row.id !== item.id),
						}
					: previous,
			);
			setSelectedCaseIds((previous) => previous.filter((id) => id !== item.id));
		} catch (err) {
			setError(errorMessage(err, m.rag_error_generic()));
		}
	};

	const handleRun = async () => {
		if (
			selectedCaseIds.length === 0 ||
			selectedCaseIds.length > RAG_EVAL_MAX_CASES_PER_RUN
		) {
			setError(
				m.rag_wb_eval_run_select_error({ max: RAG_EVAL_MAX_CASES_PER_RUN }),
			);
			return;
		}
		const params: RagEvalRunParams = {
			topK: Math.max(RAG_EVAL_TOP_K_MIN, Math.min(RAG_EVAL_TOP_K_MAX, topK)),
			scope,
			useRerank,
			useQueryRewrite,
		};
		setRunning(true);
		setError(null);
		setNotice(null);
		try {
			const run = await runRagEvalFn({
				data: {
					workspaceId,
					name: runName.trim() || undefined,
					caseIds: selectedCaseIds,
					params,
				},
			});
			setOverview((previous) =>
				previous ? { ...previous, runs: [run, ...previous.runs] } : previous,
			);
			setSelectedRunId(run.id);
			setNotice(m.rag_wb_eval_run_success({ count: run.metrics.caseCount }));
		} catch (err) {
			setError(errorMessage(err, m.rag_error_generic()));
		} finally {
			setRunning(false);
		}
	};

	const handleDeleteRun = async (run: RagEvalRunSummary) => {
		if (!window.confirm(m.rag_wb_eval_delete_confirm())) return;
		setError(null);
		setNotice(null);
		try {
			const result = await deleteRagEvalRunFn({
				data: { workspaceId, runId: run.id },
			});
			if (!result.ok) {
				setError(result.error ?? m.rag_error_generic());
				return;
			}
			setOverview((previous) =>
				previous
					? {
							...previous,
							runs: previous.runs.filter((row) => row.id !== run.id),
						}
					: previous,
			);
			if (selectedRunId === run.id) setSelectedRunId(null);
		} catch (err) {
			setError(errorMessage(err, m.rag_error_generic()));
		}
	};

	const selectedRun =
		overview?.runs.find((run) => run.id === selectedRunId) ??
		overview?.runs[0] ??
		null;
	const judgeConfigured = overview?.judgeConfigured ?? false;

	if (loading && !overview) {
		return (
			<div className="flex items-center justify-center gap-2 py-16 text-xs text-(--ink-soft)">
				<Loader2 className="animate-spin" size={15} aria-hidden="true" />
				{m.rag_wb_eval_loading()}
			</div>
		);
	}

	return (
		<div className="space-y-5">
			<div className="flex flex-wrap items-start justify-between gap-3">
				<div>
					<h3 className="display-title text-base font-bold text-(--ink)">
						{m.rag_wb_eval_title()}
					</h3>
					<p className="mt-1 max-w-2xl text-xs leading-6 text-(--ink-soft)">
						{m.rag_wb_eval_desc()}
					</p>
				</div>
				<button
					type="button"
					disabled={loading}
					className={wbGhostButtonClass}
					onClick={() => void loadOverview()}
				>
					<RefreshCw
						size={12}
						aria-hidden="true"
						className={loading ? "animate-spin" : undefined}
					/>
					{m.rag_wb_eval_refresh()}
				</button>
			</div>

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
			{notice && (
				<p className="rounded-lg border border-(--chip-line) bg-(--chip-bg) px-3 py-2 text-xs leading-5 text-(--ink-soft)">
					{notice}
				</p>
			)}

			<section className={`${wbCardClass} p-4`}>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<div>
						<h4 className="display-title text-sm font-bold text-(--ink)">
							{m.rag_wb_eval_cases_title()}
						</h4>
						<p className="mt-1 text-xs leading-5 text-(--ink-soft)">
							{m.rag_wb_eval_cases_desc()}
						</p>
					</div>
					<span className="rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-1 font-mono text-[0.6rem] text-(--ink-soft)">
						{m.rag_wb_eval_cases_count({
							count: overview?.cases.length ?? 0,
							max: RAG_EVAL_MAX_CASES_PER_RUN,
						})}
					</span>
				</div>

				<div className="mt-3 grid gap-2 md:grid-cols-2">
					<label className="md:col-span-2">
						<span className="mb-1 block text-[0.66rem] text-(--ink-soft)">
							{m.rag_wb_eval_case_question()}
						</span>
						<input
							value={question}
							onChange={(event) => setQuestion(event.target.value)}
							placeholder={m.rag_wb_eval_case_question_placeholder()}
							className={wbInputClass}
						/>
					</label>
					<label>
						<span className="mb-1 block text-[0.66rem] text-(--ink-soft)">
							{m.rag_wb_eval_case_keywords()}
						</span>
						<input
							value={expectedKeywords}
							onChange={(event) => setExpectedKeywords(event.target.value)}
							placeholder={m.rag_wb_eval_case_keywords_placeholder()}
							className={wbInputClass}
						/>
					</label>
					<label>
						<span className="mb-1 block text-[0.66rem] text-(--ink-soft)">
							{m.rag_wb_eval_case_answer()}
						</span>
						<input
							value={expectedAnswer}
							onChange={(event) => setExpectedAnswer(event.target.value)}
							placeholder={m.rag_wb_eval_case_answer_placeholder()}
							className={wbInputClass}
						/>
					</label>
				</div>
				<div className="mt-3 flex items-center justify-between gap-2">
					<span className="text-[0.62rem] text-(--ink-soft)">
						{m.rag_wb_eval_case_selected({
							count: selectedCaseIds.length,
							max: RAG_EVAL_MAX_CASES_PER_RUN,
						})}
					</span>
					<button
						type="button"
						disabled={adding}
						className={wbPrimaryButtonClass}
						onClick={() => void handleAddCase()}
					>
						<Plus size={12} aria-hidden="true" />
						{adding ? m.rag_wb_eval_case_adding() : m.rag_wb_eval_case_add()}
					</button>
				</div>

				{overview && overview.cases.length > 0 ? (
					<ul className="mt-3 space-y-2">
						{overview.cases.map((item) => {
							const checked = selectedCaseIds.includes(item.id);
							return (
								<li
									key={item.id}
									className="flex items-start gap-2 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-2"
								>
									<input
										type="checkbox"
										checked={checked}
										onChange={() => toggleCase(item.id)}
										className="mt-0.5 accent-(--sakura)"
										aria-label={item.question}
									/>
									<div className="min-w-0 flex-1">
										<p className="text-xs leading-5 text-(--ink)">
											{item.question}
										</p>
										<p className="mt-1 text-[0.62rem] leading-4 text-(--ink-soft)">
											{item.expectedKeywords
												? item.expectedKeywords
												: m.rag_wb_eval_keyword_none()}
										</p>
									</div>
									<button
										type="button"
										className={wbDangerButtonClass}
										title={m.rag_wb_eval_case_delete()}
										aria-label={m.rag_wb_eval_case_delete()}
										onClick={() => void handleDeleteCase(item)}
									>
										<Trash2 size={12} aria-hidden="true" />
									</button>
								</li>
							);
						})}
					</ul>
				) : (
					<p className="mt-3 rounded-lg border border-dashed border-(--chip-line) px-3 py-4 text-center text-xs text-(--ink-soft)">
						{m.rag_wb_eval_case_empty()}
					</p>
				)}
			</section>

			<section className={`${wbCardClass} p-4`}>
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h4 className="display-title text-sm font-bold text-(--ink)">
						{m.rag_wb_eval_run_title()}
					</h4>
					<span className="rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-1 text-[0.6rem] text-(--ink-soft)">
						{judgeConfigured
							? m.rag_wb_eval_judge_on()
							: m.rag_wb_eval_judge_off()}
					</span>
				</div>
				<p className="mt-1 text-xs leading-5 text-(--ink-soft)">
					{m.rag_wb_eval_run_hint()}
				</p>
				<div className="mt-3 grid gap-3 md:grid-cols-2">
					<label>
						<span className="mb-1 block text-[0.66rem] text-(--ink-soft)">
							{m.rag_wb_eval_run_name()}
						</span>
						<input
							value={runName}
							onChange={(event) => setRunName(event.target.value)}
							placeholder={m.rag_wb_eval_run_name_placeholder()}
							className={wbInputClass}
						/>
					</label>
					<div className="grid grid-cols-2 gap-2">
						<label>
							<span className="mb-1 block text-[0.66rem] text-(--ink-soft)">
								{m.rag_wb_eval_run_topk()}
							</span>
							<input
								type="number"
								min={RAG_EVAL_TOP_K_MIN}
								max={RAG_EVAL_TOP_K_MAX}
								value={topK}
								onChange={(event) =>
									setTopK(
										Math.max(
											RAG_EVAL_TOP_K_MIN,
											Math.min(
												RAG_EVAL_TOP_K_MAX,
												Number.parseInt(event.target.value || "5", 10) || 5,
											),
										),
									)
								}
								className={wbInputClass}
							/>
						</label>
						<label>
							<span className="mb-1 block text-[0.66rem] text-(--ink-soft)">
								{m.rag_wb_eval_run_scope()}
							</span>
							<select
								value={scope}
								onChange={(event) =>
									setScope(event.target.value as KnowledgeScope)
								}
								className={wbInputClass}
							>
								<option value="all">{m.rag_scope_all()}</option>
								<option value="platform">{m.rag_scope_platform()}</option>
								<option value="personal">{m.rag_scope_personal()}</option>
							</select>
						</label>
					</div>
				</div>
				<div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-(--ink-soft)">
					<label className="flex items-center gap-1.5">
						<input
							type="checkbox"
							checked={useRerank}
							onChange={(event) => setUseRerank(event.target.checked)}
							className="accent-(--sakura)"
						/>
						{m.rag_wb_eval_run_rerank()}
					</label>
					<label className="flex items-center gap-1.5">
						<input
							type="checkbox"
							checked={useQueryRewrite}
							onChange={(event) => setUseQueryRewrite(event.target.checked)}
							className="accent-(--sakura)"
						/>
						{m.rag_wb_eval_run_rewrite()}
					</label>
				</div>
				<div className="mt-3 flex justify-end">
					<button
						type="button"
						disabled={running || !overview || overview.cases.length === 0}
						className={wbPrimaryButtonClass}
						onClick={() => void handleRun()}
					>
						{running ? (
							<Loader2 size={12} className="animate-spin" aria-hidden="true" />
						) : (
							<Play size={12} aria-hidden="true" />
						)}
						{running ? m.rag_wb_eval_run_running() : m.rag_wb_eval_run_submit()}
					</button>
				</div>
			</section>

			<section className={`${wbCardClass} p-4`}>
				<h4 className="display-title text-sm font-bold text-(--ink)">
					{m.rag_wb_eval_results_title()}
				</h4>
				{selectedRun ? (
					<div className="mt-3 space-y-4">
						<p className="text-[0.64rem] text-(--ink-soft)">
							{selectedRun.name} ·{" "}
							{m.rag_wb_eval_params_summary({
								topK: selectedRun.params.topK,
								scope: scopeLabel(selectedRun.params.scope),
								rerank: selectedRun.params.useRerank
									? m.rag_wb_eval_params_on()
									: m.rag_wb_eval_params_off(),
								rewrite: selectedRun.params.useQueryRewrite
									? m.rag_wb_eval_params_on()
									: m.rag_wb_eval_params_off(),
							})}
						</p>
						<div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
							{[
								{
									label: m.rag_wb_eval_metric_cases(),
									value: String(selectedRun.metrics.caseCount),
								},
								{
									label: m.rag_wb_eval_metric_keyword(),
									value: formatPercent(selectedRun.metrics.keywordHitRate),
								},
								{
									label: m.rag_wb_eval_metric_judge(),
									value:
										selectedRun.metrics.avgJudgeScore === null
											? m.rag_wb_eval_no_judge()
											: `${selectedRun.metrics.avgJudgeScore.toFixed(1)} / 10`,
								},
								{
									label: m.rag_wb_eval_metric_citation(),
									value: formatPercent(
										selectedRun.metrics.citationCoverageRate,
									),
								},
								{
									label: m.rag_wb_eval_metric_chat_rate(),
									value: formatPercent(selectedRun.metrics.chatUsedRate),
								},
								{
									label: m.rag_wb_eval_metric_latency(),
									value: m.rag_meta_latency({
										ms: selectedRun.metrics.avgLatencyMs,
									}),
								},
								{
									label: m.rag_wb_eval_metric_errors(),
									value: String(selectedRun.metrics.errorCount),
								},
							].map((card) => (
								<div
									key={card.label}
									className="rounded-lg border border-(--chip-line) bg-(--chip-bg) px-3 py-2"
								>
									<p className="text-[0.62rem] text-(--ink-soft)">
										{card.label}
									</p>
									<p className="display-title mt-1 text-base font-bold text-(--ink)">
										{card.value}
									</p>
								</div>
							))}
						</div>
						<div className="overflow-x-auto">
							<table className="w-full min-w-[720px] border-collapse text-left text-[0.68rem]">
								<thead>
									<tr className="border-b border-(--chip-line) text-(--ink-soft)">
										<th className="py-2 pr-3 font-medium">
											{m.rag_wb_eval_col_question()}
										</th>
										<th className="px-2 py-2 font-medium">
											{m.rag_wb_eval_col_keyword()}
										</th>
										<th className="px-2 py-2 font-medium">
											{m.rag_wb_eval_col_judge()}
										</th>
										<th className="px-2 py-2 font-medium">
											{m.rag_wb_eval_col_citations()}
										</th>
										<th className="px-2 py-2 font-medium">
											{m.rag_wb_eval_col_latency()}
										</th>
										<th className="py-2 pl-2 font-medium">
											{m.rag_wb_eval_col_answer()}
										</th>
									</tr>
								</thead>
								<tbody>
									{selectedRun.results.map((result: RagEvalCaseResult) => (
										<tr
											key={result.caseId}
											className="border-b border-(--chip-line)/50 align-top text-(--ink)"
										>
											<td className="max-w-[180px] py-2 pr-3">
												{result.question}
											</td>
											<td className="px-2 py-2 font-mono">
												{result.keywordHits.length +
													result.keywordMisses.length ===
												0
													? "—"
													: formatPercent(result.keywordHitRate)}
												{result.keywordMisses.length > 0 && (
													<p
														className="mt-0.5 max-w-[140px] truncate text-[0.6rem] text-(--sakura-deep)"
														title={`${m.rag_wb_eval_col_keyword()}: ${result.keywordMisses.join(", ")}`}
													>
														{result.keywordMisses.join(", ")}
													</p>
												)}
											</td>
											<td className="px-2 py-2 font-mono">
												{result.judgeScore === null
													? m.rag_wb_eval_no_judge()
													: `${result.judgeScore.toFixed(1)} / 10`}
											</td>
											<td className="px-2 py-2 font-mono">
												{result.citationsCount}
											</td>
											<td className="px-2 py-2 font-mono">
												{m.rag_meta_latency({ ms: result.latencyMs })}
											</td>
											<td className="max-w-[260px] py-2 pl-2 text-[0.64rem] leading-4">
												{result.error ? (
													<span className="text-(--sakura-deep)">
														{result.error}
													</span>
												) : (
													<span className="line-clamp-2" title={result.answer}>
														{result.answer || m.rag_wb_eval_answer_empty()}
													</span>
												)}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</div>
				) : (
					<p className="mt-3 rounded-lg border border-dashed border-(--chip-line) px-3 py-4 text-center text-xs text-(--ink-soft)">
						{m.rag_wb_eval_results_empty()}
					</p>
				)}
			</section>

			<section className={`${wbCardClass} p-4`}>
				<h4 className="display-title text-sm font-bold text-(--ink)">
					{m.rag_wb_eval_history_title()}
				</h4>
				{overview && overview.runs.length > 0 ? (
					<ul className="mt-3 space-y-2">
						{overview.runs.map((run) => {
							const active = selectedRun?.id === run.id;
							return (
								<li
									key={run.id}
									className={`flex flex-wrap items-center gap-2 rounded-lg border px-2.5 py-2 ${
										active
											? "border-(--sakura)/50 bg-(--sakura)/10"
											: "border-(--chip-line) bg-(--chip-bg)"
									}`}
								>
									<div className="min-w-0 flex-1">
										<p className="text-xs text-(--ink)">{run.name}</p>
										<p className="mt-0.5 text-[0.6rem] font-mono text-(--ink-soft)">
											{new Date(run.createdAt).toLocaleString()} ·{" "}
											{m.rag_wb_eval_params_summary({
												topK: run.params.topK,
												scope: scopeLabel(run.params.scope),
												rerank: run.params.useRerank
													? m.rag_wb_eval_params_on()
													: m.rag_wb_eval_params_off(),
												rewrite: run.params.useQueryRewrite
													? m.rag_wb_eval_params_on()
													: m.rag_wb_eval_params_off(),
											})}{" "}
											· {formatPercent(run.metrics.keywordHitRate)}
										</p>
									</div>
									<button
										type="button"
										className={wbGhostButtonClass}
										onClick={() => setSelectedRunId(run.id)}
									>
										{active
											? m.rag_wb_eval_history_viewing()
											: m.rag_wb_eval_history_view()}
									</button>
									<button
										type="button"
										className={wbDangerButtonClass}
										title={m.rag_wb_eval_history_delete()}
										aria-label={m.rag_wb_eval_history_delete()}
										onClick={() => void handleDeleteRun(run)}
									>
										<Trash2 size={12} aria-hidden="true" />
									</button>
								</li>
							);
						})}
					</ul>
				) : (
					<p className="mt-3 rounded-lg border border-dashed border-(--chip-line) px-3 py-4 text-center text-xs text-(--ink-soft)">
						{m.rag_wb_eval_history_empty()}
					</p>
				)}
			</section>
		</div>
	);
}
