import type {
	KnowledgeCitation,
	KnowledgeScope,
	RagEvalCaseResult,
	RagEvalCaseView,
	RagEvalRunMetrics,
	RagEvalRunParams,
	RagEvalRunSummary,
} from "@dam/contracts/knowledge/knowledge";
import {
	KNOWLEDGE_DEFAULT_TOP_K,
	KNOWLEDGE_SCOPES,
	RAG_EVAL_MAX_CASES,
} from "@dam/contracts/knowledge/knowledge";
import {
	evaluateKeywordCoverage,
	parseExpectedKeywords,
	parseJudgeScore,
	summarizeEvalResults,
} from "@dam/domain/knowledge/evaluation";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import type {
	Prisma,
	RagEvalCase,
	RagEvalRun,
} from "@dam/server-kit/generated/prisma/client";
import { answerKnowledgeQuestionStream } from "./answer.server";
import { completeChat } from "./providers.server";
import type {
	ResolvedRoleConfig,
	ResolvedWorkspaceProviders,
} from "./workspace-config.server";

function toCaseView(row: RagEvalCase): RagEvalCaseView {
	return {
		id: row.id,
		question: row.question,
		expectedKeywords: row.expectedKeywords,
		expectedAnswer: row.expectedAnswer,
		createdAt: row.createdAt.toISOString(),
	};
}

export async function listEvalCases(
	workspaceId: string,
): Promise<RagEvalCaseView[]> {
	const rows = await getPrisma().ragEvalCase.findMany({
		where: { workspaceId },
		orderBy: { createdAt: "asc" },
	});
	return rows.map(toCaseView);
}

export async function createEvalCase(
	workspaceId: string,
	input: {
		question: string;
		expectedKeywords?: string;
		expectedAnswer?: string;
	},
): Promise<RagEvalCaseView> {
	const prisma = getPrisma();
	const count = await prisma.ragEvalCase.count({ where: { workspaceId } });
	if (count >= RAG_EVAL_MAX_CASES) {
		throw new Error(`黄金集最多保存 ${RAG_EVAL_MAX_CASES} 条用例`);
	}
	const row = await prisma.ragEvalCase.create({
		data: {
			workspaceId,
			question: input.question.trim(),
			expectedKeywords: input.expectedKeywords?.trim() ?? "",
			expectedAnswer: input.expectedAnswer?.trim() ?? "",
		},
	});
	return toCaseView(row);
}

export async function deleteEvalCase(
	workspaceId: string,
	caseId: string,
): Promise<boolean> {
	const result = await getPrisma().ragEvalCase.deleteMany({
		where: { id: caseId, workspaceId },
	});
	return result.count > 0;
}

function asRecord(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null
		? (value as Record<string, unknown>)
		: {};
}

function parseStoredParams(raw: unknown): RagEvalRunParams {
	const record = asRecord(raw);
	const topK =
		typeof record.topK === "number" && Number.isFinite(record.topK)
			? Math.max(1, Math.min(12, Math.round(record.topK)))
			: KNOWLEDGE_DEFAULT_TOP_K;
	const scope = KNOWLEDGE_SCOPES.includes(record.scope as KnowledgeScope)
		? (record.scope as KnowledgeScope)
		: "all";
	return {
		topK,
		scope,
		useRerank: record.useRerank !== false,
		useQueryRewrite: record.useQueryRewrite !== false,
	};
}

function parseStoredMetrics(raw: unknown): RagEvalRunMetrics {
	const record = asRecord(raw);
	const numberOr = (value: unknown, fallback: number) =>
		typeof value === "number" && Number.isFinite(value) ? value : fallback;
	return {
		caseCount: numberOr(record.caseCount, 0),
		keywordHitRate: numberOr(record.keywordHitRate, 0),
		avgJudgeScore:
			typeof record.avgJudgeScore === "number" &&
			Number.isFinite(record.avgJudgeScore)
				? record.avgJudgeScore
				: null,
		avgCitations: numberOr(record.avgCitations, 0),
		chatUsedRate: numberOr(record.chatUsedRate, 0),
		citationCoverageRate: numberOr(record.citationCoverageRate, 0),
		avgLatencyMs: numberOr(record.avgLatencyMs, 0),
		errorCount: numberOr(record.errorCount, 0),
	};
}

function toRunSummary(row: RagEvalRun): RagEvalRunSummary {
	const results = Array.isArray(row.results)
		? (row.results as unknown as RagEvalCaseResult[])
		: [];
	return {
		id: row.id,
		name: row.name,
		params: parseStoredParams(row.params),
		metrics: parseStoredMetrics(row.metrics),
		results,
		createdAt: row.createdAt.toISOString(),
	};
}

export async function listEvalRuns(
	workspaceId: string,
	limit = 20,
): Promise<RagEvalRunSummary[]> {
	const rows = await getPrisma().ragEvalRun.findMany({
		where: { workspaceId },
		orderBy: { createdAt: "desc" },
		take: Math.max(1, Math.min(50, limit)),
	});
	return rows.map(toRunSummary);
}

export async function createEvalRun(
	workspaceId: string,
	input: {
		name: string;
		params: RagEvalRunParams;
		metrics: RagEvalRunMetrics;
		results: RagEvalCaseResult[];
	},
): Promise<RagEvalRunSummary> {
	const row = await getPrisma().ragEvalRun.create({
		data: {
			workspaceId,
			name: input.name,
			params: input.params as unknown as Prisma.InputJsonValue,
			metrics: input.metrics as unknown as Prisma.InputJsonValue,
			results: input.results as unknown as Prisma.InputJsonValue,
		},
	});
	return toRunSummary(row);
}

export async function deleteEvalRun(
	workspaceId: string,
	runId: string,
): Promise<boolean> {
	const result = await getPrisma().ragEvalRun.deleteMany({
		where: { id: runId, workspaceId },
	});
	return result.count > 0;
}

export async function judgeEvalAnswer(input: {
	judge: ResolvedRoleConfig;
	question: string;
	answer: string;
	citations: readonly KnowledgeCitation[];
	expectedKeywords: readonly string[];
	expectedAnswer: string;
}): Promise<{ score: number | null; reason: string | null }> {
	const reference = input.citations
		.slice(0, 6)
		.map(
			(citation, index) =>
				`[${index + 1}] 《${citation.title}》${citation.headingPath ? ` · ${citation.headingPath}` : ""}\n${citation.snippet}`,
		)
		.join("\n\n");
	const expectationLines: string[] = [];
	if (input.expectedKeywords.length > 0) {
		expectationLines.push(`期望关键词：${input.expectedKeywords.join("、")}`);
	}
	if (input.expectedAnswer.trim()) {
		expectationLines.push(`参考答案：${input.expectedAnswer.trim()}`);
	}
	const completion = await completeChat(
		[
			{
				role: "system",
				content:
					'你是严格的 RAG 回答评测员。请根据问题、模型回答与参考资料，从准确性、完整性、是否基于参考资料作答三个方面评分（0-10 分，10 分为最佳）。只输出 JSON：{"score": 数字, "reason": "简短理由"}。',
			},
			{
				role: "user",
				content: [
					`问题：${input.question}`,
					`模型回答：${input.answer}`,
					reference ? `参考资料：\n${reference}` : "参考资料：无",
					...expectationLines,
				].join("\n\n"),
			},
		],
		{ config: input.judge.config, maxTokens: 320, temperature: 0 },
	);
	if (!completion) {
		return { score: null, reason: "判定模型调用失败" };
	}
	return parseJudgeScore(completion.content);
}

export async function evaluateGoldenSet(input: {
	cases: readonly RagEvalCaseView[];
	params: RagEvalRunParams;
	baseIds: readonly string[];
	workspaceBaseIds?: readonly string[];
	providers: ResolvedWorkspaceProviders;
}): Promise<{ metrics: RagEvalRunMetrics; results: RagEvalCaseResult[] }> {
	const effectiveProviders: ResolvedWorkspaceProviders = {
		...input.providers,
		rerank: input.params.useRerank ? input.providers.rerank : null,
		queryRewrite: input.params.useQueryRewrite
			? input.providers.queryRewrite
			: null,
	};
	const results: RagEvalCaseResult[] = [];
	for (const item of input.cases) {
		const startedAt = Date.now();
		const keywords = parseExpectedKeywords(item.expectedKeywords);
		try {
			const ask = await answerKnowledgeQuestionStream({
				question: item.question,
				baseIds: input.baseIds,
				workspaceBaseIds: input.workspaceBaseIds,
				topK: input.params.topK,
				scope: input.params.scope,
				providers: effectiveProviders,
				skipLog: true,
			});
			const coverage = evaluateKeywordCoverage(
				ask.answer,
				ask.citations.flatMap((citation) => [
					citation.title,
					citation.headingPath,
					citation.snippet,
				]),
				keywords,
			);
			let judgeScore: number | null = null;
			let judgeReason: string | null = null;
			if (effectiveProviders.judge) {
				const judged = await judgeEvalAnswer({
					judge: effectiveProviders.judge,
					question: item.question,
					answer: ask.answer,
					citations: ask.citations,
					expectedKeywords: keywords,
					expectedAnswer: item.expectedAnswer,
				});
				judgeScore = judged.score;
				judgeReason = judged.reason;
			}
			results.push({
				caseId: item.id,
				question: item.question,
				answer: ask.answer,
				citationsCount: ask.citations.length,
				retrievalMode: ask.retrievalMode,
				chatUsed: ask.chatUsed,
				keywordHitRate: coverage.hitRate,
				keywordHits: coverage.hits,
				keywordMisses: coverage.misses,
				judgeScore,
				judgeReason,
				latencyMs: ask.latencyMs,
				error: null,
			});
		} catch (error) {
			results.push({
				caseId: item.id,
				question: item.question,
				answer: "",
				citationsCount: 0,
				retrievalMode: "keyword",
				chatUsed: false,
				keywordHitRate: 0,
				keywordHits: [],
				keywordMisses: keywords,
				judgeScore: null,
				judgeReason: null,
				latencyMs: Date.now() - startedAt,
				error: error instanceof Error ? error.message : "评测失败",
			});
		}
	}
	const metrics = summarizeEvalResults(
		results.map((result) => ({
			keywordHitRate: result.keywordHitRate,
			keywordTotal: result.keywordHits.length + result.keywordMisses.length,
			judgeScore: result.judgeScore,
			citationsCount: result.citationsCount,
			chatUsed: result.chatUsed,
			latencyMs: result.latencyMs,
			error: result.error,
		})),
	);
	return { metrics, results };
}
