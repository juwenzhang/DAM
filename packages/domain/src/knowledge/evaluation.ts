/**
 * 黄金集评测纯函数：关键词覆盖、判定模型输出解析与指标聚合。
 */

export function parseExpectedKeywords(raw: string): string[] {
	const seen = new Set<string>();
	const keywords: string[] = [];
	for (const piece of raw.split(/[,，、;；\n]+/)) {
		const trimmed = piece.trim();
		if (!trimmed) continue;
		const key = trimmed.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		keywords.push(trimmed);
	}
	return keywords;
}

export interface KeywordCoverageResult {
	hits: string[];
	misses: string[];
	hitRate: number;
}

export function evaluateKeywordCoverage(
	answer: string,
	citationTexts: readonly string[],
	expectedKeywords: readonly string[],
): KeywordCoverageResult {
	const keywords = expectedKeywords
		.map((keyword) => keyword.trim())
		.filter(Boolean);
	if (keywords.length === 0) {
		return { hits: [], misses: [], hitRate: 0 };
	}
	const haystack = [answer, ...citationTexts].join("\n").toLowerCase();
	const hits: string[] = [];
	const misses: string[] = [];
	for (const keyword of keywords) {
		if (haystack.includes(keyword.toLowerCase())) hits.push(keyword);
		else misses.push(keyword);
	}
	return {
		hits,
		misses,
		hitRate: Math.round((hits.length / keywords.length) * 1000) / 1000,
	};
}

export interface JudgeScoreResult {
	score: number | null;
	reason: string | null;
}

function clampScore(value: number): number {
	if (!Number.isFinite(value)) return 0;
	return Math.max(0, Math.min(10, value));
}

function tryParseJsonObject(raw: string): Record<string, unknown> | null {
	const cleaned = raw
		.replace(/^\s*```(?:json)?\s*/i, "")
		.replace(/\s*```\s*$/i, "")
		.trim();
	const start = cleaned.indexOf("{");
	const end = cleaned.lastIndexOf("}");
	if (start === -1 || end <= start) return null;
	try {
		const parsed = JSON.parse(cleaned.slice(start, end + 1));
		return typeof parsed === "object" && parsed !== null
			? (parsed as Record<string, unknown>)
			: null;
	} catch {
		return null;
	}
}

export function parseJudgeScore(
	raw: string | null | undefined,
): JudgeScoreResult {
	if (!raw || !raw.trim()) return { score: null, reason: null };
	const text = raw.trim();
	const record = tryParseJsonObject(text);
	if (record) {
		const rawScore =
			record.score ?? record.Score ?? record["评分"] ?? record["分数"];
		const numeric =
			typeof rawScore === "number"
				? rawScore
				: typeof rawScore === "string"
					? Number.parseFloat(rawScore)
					: Number.NaN;
		if (Number.isFinite(numeric)) {
			const reasonRaw =
				record.reason ?? record.Reason ?? record["理由"] ?? null;
			return {
				score: clampScore(numeric),
				reason:
					typeof reasonRaw === "string" && reasonRaw.trim()
						? reasonRaw.trim().slice(0, 300)
						: null,
			};
		}
	}
	const labeled = text.match(
		/(?:score|评分|分数|得分)\s*[:：=]?\s*(-?\d+(?:\.\d+)?)/i,
	);
	const fraction = text.match(/(-?\d+(?:\.\d+)?)\s*\/\s*10/);
	const firstNumber = text.match(/-?\d+(?:\.\d+)?/);
	const matched = labeled ?? fraction ?? firstNumber;
	if (!matched) return { score: null, reason: text.slice(0, 300) };
	const value = Number.parseFloat(matched[1] ?? matched[0]);
	if (!Number.isFinite(value))
		return { score: null, reason: text.slice(0, 300) };
	return { score: clampScore(value), reason: text.slice(0, 300) };
}

export interface EvalScoreInput {
	keywordHitRate: number;
	keywordTotal?: number;
	judgeScore: number | null;
	citationsCount: number;
	chatUsed: boolean;
	latencyMs: number;
	error?: string | null;
}

export interface EvalAggregateMetrics {
	caseCount: number;
	keywordHitRate: number;
	avgJudgeScore: number | null;
	avgCitations: number;
	chatUsedRate: number;
	citationCoverageRate: number;
	avgLatencyMs: number;
	errorCount: number;
}

function round(value: number, digits: number): number {
	const factor = 10 ** digits;
	return Math.round(value * factor) / factor;
}

export function summarizeEvalResults(
	results: readonly EvalScoreInput[],
): EvalAggregateMetrics {
	const caseCount = results.length;
	const errorCount = results.filter((item) => Boolean(item.error)).length;
	if (caseCount === 0) {
		return {
			caseCount: 0,
			keywordHitRate: 0,
			avgJudgeScore: null,
			avgCitations: 0,
			chatUsedRate: 0,
			citationCoverageRate: 0,
			avgLatencyMs: 0,
			errorCount: 0,
		};
	}
	const keywordApplicable = results.filter(
		(item) => (item.keywordTotal ?? 0) > 0,
	);
	const keywordHitRate =
		keywordApplicable.length > 0
			? round(
					keywordApplicable.reduce(
						(sum, item) => sum + item.keywordHitRate,
						0,
					) / keywordApplicable.length,
					3,
				)
			: 0;
	const judgeScores = results
		.map((item) => item.judgeScore)
		.filter((score): score is number => score !== null);
	const avgJudgeScore =
		judgeScores.length > 0
			? round(
					judgeScores.reduce((sum, score) => sum + score, 0) /
						judgeScores.length,
					2,
				)
			: null;
	const okResults = results.filter((item) => !item.error);
	const avgCitations =
		okResults.length > 0
			? round(
					okResults.reduce((sum, item) => sum + item.citationsCount, 0) /
						okResults.length,
					2,
				)
			: 0;
	const chatUsedRate = round(
		results.filter((item) => item.chatUsed).length / caseCount,
		3,
	);
	const citationCoverageRate = round(
		results.filter((item) => item.citationsCount > 0).length / caseCount,
		3,
	);
	const avgLatencyMs = Math.round(
		results.reduce((sum, item) => sum + item.latencyMs, 0) / caseCount,
	);
	return {
		caseCount,
		keywordHitRate,
		avgJudgeScore,
		avgCitations,
		chatUsedRate,
		citationCoverageRate,
		avgLatencyMs,
		errorCount,
	};
}
