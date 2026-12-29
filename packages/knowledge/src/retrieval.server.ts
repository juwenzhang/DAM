import type { KnowledgeRetrievalMode } from "@dam/contracts/knowledge/knowledge";
import {
	cosineSimilarity,
	deriveSearchTerms,
	type RankedItem,
	reciprocalRankFusion,
} from "@dam/domain/knowledge/ranking";
import {
	type RerankConfig,
	type RerankResult,
	rerankDocuments,
} from "./providers.server";
import {
	findVectorCandidates,
	getRetrievalCandidatesByIds,
	type RetrievalCandidate,
	rankKeywordChunks,
} from "./store.server";

export interface RetrievedChunk extends RetrievalCandidate {
	score: number;
}

const RECALL_LIMIT = 60;

export interface RetrieveKnowledgeInput {
	baseIds: readonly string[];
	query: string;
	queryEmbedding?: readonly number[] | null;
	topK: number;
	/** 可选重排模型；调用失败时保留 RRF 融合结果 */
	rerank?: { config: RerankConfig } | null;
}

export interface RetrieveKnowledgeResult {
	chunks: RetrievedChunk[];
	mode: KnowledgeRetrievalMode;
	reranked: boolean;
}

/**
 * 混合检索：向量语义召回 + 关键词召回，经 RRF 融合后截断 topK。
 * 关键词过滤与打分在数据库侧完成，正文只对最终入选 chunk 按 id 回取，
 * 避免远程 Postgres 下全量正文传输导致的秒级以上延迟。
 */
export async function retrieveKnowledgeChunks(
	input: RetrieveKnowledgeInput,
): Promise<RetrieveKnowledgeResult> {
	const keywordHits = await rankKeywordChunks({
		baseIds: input.baseIds,
		query: input.query,
		terms: deriveSearchTerms(input.query),
		limit: RECALL_LIMIT,
	});
	const keywordRanked: RankedItem[] = keywordHits.map((hit) => ({
		id: hit.chunkId,
		score: hit.score,
	}));

	let vectorRanked: RankedItem[] = [];
	const queryEmbedding = input.queryEmbedding ?? null;
	if (queryEmbedding && queryEmbedding.length > 0) {
		const vectorRows = await findVectorCandidates(input.baseIds);
		vectorRanked = vectorRows
			.filter(
				(candidate) =>
					candidate.embedding.length > 0 &&
					candidate.embedding.length === queryEmbedding.length,
			)
			.map((candidate) => ({
				id: candidate.chunkId,
				score: cosineSimilarity(queryEmbedding, candidate.embedding),
			}))
			.filter((item) => item.score > 0.05)
			.sort((left, right) => right.score - left.score)
			.slice(0, RECALL_LIMIT);
	}

	const lists: RankedItem[][] = [];
	const weights: number[] = [];
	if (vectorRanked.length > 0) {
		lists.push(vectorRanked);
		weights.push(1);
	}
	if (keywordRanked.length > 0) {
		lists.push(keywordRanked);
		weights.push(1.1);
	}
	if (lists.length === 0) {
		return { chunks: [], mode: "keyword", reranked: false };
	}

	// 重排需要更大的候选池，融合后先取 topK * 2 再重排
	const recallSize = input.rerank ? Math.min(input.topK * 2, 20) : input.topK;
	const fused = reciprocalRankFusion(lists, { k: 60, weights }).slice(
		0,
		recallSize,
	);
	const selectedIds = fused.map((item) => item.id);
	const candidates = await getRetrievalCandidatesByIds(selectedIds);
	const byId = new Map(
		candidates.map((candidate) => [candidate.chunkId, candidate] as const),
	);
	const chunks: RetrievedChunk[] = [];
	for (const item of fused) {
		const candidate = byId.get(item.id);
		if (candidate) chunks.push({ ...candidate, score: item.score });
	}
	const mode: KnowledgeRetrievalMode =
		vectorRanked.length > 0 ? "hybrid" : "keyword";

	if (input.rerank && chunks.length > 1) {
		const reranked = await rerankDocuments(
			input.rerank.config,
			input.query,
			chunks.map((chunk) =>
				`${chunk.title}\n${chunk.headingPath}\n${chunk.content}`.slice(0, 2000),
			),
			input.topK,
		);
		if (reranked && reranked.length > 0) {
			const ordered: RetrievedChunk[] = [];
			for (const row of reranked as RerankResult[]) {
				const candidate = chunks[row.index];
				if (candidate) ordered.push({ ...candidate, score: row.score });
			}
			if (ordered.length > 0) {
				return { chunks: ordered, mode, reranked: true };
			}
		}
	}

	return {
		chunks: chunks.slice(0, input.topK),
		mode,
		reranked: false,
	};
}
