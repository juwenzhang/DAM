import type { RagAnalytics } from "@dam/contracts/knowledge/knowledge";
import { getPrisma } from "@dam/server-kit/db/prisma.server";

const DAILY_WINDOW_DAYS = 14;
const RECENT_LIMIT = 20;
const TOP_QUESTIONS_LIMIT = 8;

export interface AnalyticsLogRow {
	id: string;
	question: string;
	retrievalMode: string;
	chatUsed: boolean;
	citationsCount: number;
	latencyMs: number;
	createdAt: Date;
}

function utcDateKey(date: Date): string {
	return date.toISOString().slice(0, 10);
}

function buildDailyWindow(
	counts: Map<string, number>,
	now: Date,
): Array<{ date: string; count: number }> {
	const daily: Array<{ date: string; count: number }> = [];
	for (let offset = DAILY_WINDOW_DAYS - 1; offset >= 0; offset -= 1) {
		const day = new Date(now.getTime() - offset * 24 * 60 * 60 * 1000);
		const key = utcDateKey(day);
		daily.push({ date: key, count: counts.get(key) ?? 0 });
	}
	return daily;
}

/** 纯统计：把埋点日志聚合为工作台评测面板使用的指标 */
export function summarizeQueryLogs(
	rows: readonly AnalyticsLogRow[],
	now: Date = new Date(),
): RagAnalytics {
	const totalQueries = rows.length;
	if (totalQueries === 0) {
		return {
			totalQueries: 0,
			chatUsedRate: 0,
			noCitationCount: 0,
			modeCounts: { hybrid: 0, keyword: 0 },
			avgLatencyMs: 0,
			p95LatencyMs: 0,
			avgCitations: 0,
			daily: buildDailyWindow(new Map(), now),
			topQuestions: [],
			recent: [],
		};
	}

	let chatUsedCount = 0;
	let noCitationCount = 0;
	let hybridCount = 0;
	let keywordCount = 0;
	let totalLatency = 0;
	let totalCitations = 0;
	const latencies: number[] = [];
	const dailyCounts = new Map<string, number>();
	const questionCounts = new Map<string, number>();

	for (const row of rows) {
		if (row.chatUsed) chatUsedCount += 1;
		if (row.citationsCount === 0) noCitationCount += 1;
		if (row.retrievalMode === "hybrid") hybridCount += 1;
		else keywordCount += 1;
		totalLatency += row.latencyMs;
		totalCitations += row.citationsCount;
		latencies.push(row.latencyMs);
		const dayKey = utcDateKey(row.createdAt);
		dailyCounts.set(dayKey, (dailyCounts.get(dayKey) ?? 0) + 1);
		const question = row.question.replace(/\s+/g, " ").trim();
		if (question) {
			questionCounts.set(question, (questionCounts.get(question) ?? 0) + 1);
		}
	}

	const sortedLatencies = [...latencies].sort((left, right) => left - right);
	const p95Index = Math.min(
		sortedLatencies.length - 1,
		Math.ceil(sortedLatencies.length * 0.95) - 1,
	);
	const p95LatencyMs = sortedLatencies[Math.max(0, p95Index)] ?? 0;

	const topQuestions = [...questionCounts.entries()]
		.map(([question, count]) => ({ question, count }))
		.sort((left, right) => right.count - left.count)
		.slice(0, TOP_QUESTIONS_LIMIT);

	const recent = rows.slice(0, RECENT_LIMIT).map((row) => ({
		id: row.id,
		question: row.question,
		retrievalMode: row.retrievalMode,
		chatUsed: row.chatUsed,
		citationsCount: row.citationsCount,
		latencyMs: row.latencyMs,
		createdAt: row.createdAt.toISOString(),
	}));

	return {
		totalQueries,
		chatUsedRate: Number((chatUsedCount / totalQueries).toFixed(3)),
		noCitationCount,
		modeCounts: { hybrid: hybridCount, keyword: keywordCount },
		avgLatencyMs: Math.round(totalLatency / totalQueries),
		p95LatencyMs,
		avgCitations: Number((totalCitations / totalQueries).toFixed(2)),
		daily: buildDailyWindow(dailyCounts, now),
		topQuestions,
		recent,
	};
}

export async function getWorkspaceAnalytics(
	workspaceId: string,
): Promise<RagAnalytics> {
	const prisma = getPrisma();
	const rows = await prisma.knowledgeQueryLog.findMany({
		where: { workspaceId },
		orderBy: { createdAt: "desc" },
		take: 5000,
		select: {
			id: true,
			question: true,
			retrievalMode: true,
			chatUsed: true,
			citationsCount: true,
			latencyMs: true,
			createdAt: true,
		},
	});
	return summarizeQueryLogs(rows);
}
