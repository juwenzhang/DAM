import type { KnowledgeRetrievalMode } from "@dam/contracts/knowledge/knowledge";
import {
	cosineSimilarity,
	deriveSearchTerms,
	type RankedItem,
	reciprocalRankFusion,
} from "@dam/domain/knowledge/ranking";
import {
	findDataStoreVectorRows,
	getDataStoreCandidatesByIds,
	rankKeywordChunksInDataStore,
} from "./data-store.server";
import {
	createGraphStoreAdapterFromUrl,
	extractQueryGraphTerms,
} from "./graph-store.server";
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
import { createVectorStoreAdapterFromUrl } from "./vector-store.server";

export interface RetrievedChunk extends RetrievalCandidate {
	score: number;
}

const RECALL_LIMIT = 60;

export interface RetrievalStorageBackends {
	dataStoreUrl: string | null;
	vectorStoreUrl: string | null;
	graphStoreUrl: string | null;
}

export interface RetrieveKnowledgeInput {
	baseIds: readonly string[];
	/** 归属当前工作区的 base（平台 base 始终在平台库检索；不传时视为全部工作区） */
	workspaceBaseIds?: readonly string[];
	query: string;
	queryEmbedding?: readonly number[] | null;
	topK: number;
	/** 可选重排模型；调用失败时保留 RRF 融合结果 */
	rerank?: { config: RerankConfig } | null;
	/** 工作区自定义存储配置：data / vector / graph */
	storage?: RetrievalStorageBackends | null;
}

export interface RetrieveKnowledgeResult {
	chunks: RetrievedChunk[];
	mode: KnowledgeRetrievalMode;
	reranked: boolean;
}

function warnDegrade(label: string, error: unknown): void {
	console.warn(
		`[knowledge] ${label}失败，已降级：`,
		error instanceof Error ? error.message : error,
	);
}

async function rankPlatformVectors(
	baseIds: readonly string[],
	queryEmbedding: readonly number[],
): Promise<RankedItem[]> {
	const rows = await findVectorCandidates(baseIds, queryEmbedding.length);
	return rows
		.filter(
			(row) =>
				row.embedding.length > 0 &&
				row.embedding.length === queryEmbedding.length,
		)
		.map((row) => ({
			id: row.chunkId,
			score: cosineSimilarity(queryEmbedding, row.embedding),
		}))
		.filter((item) => item.score > 0.05)
		.sort((left, right) => right.score - left.score)
		.slice(0, RECALL_LIMIT);
}

async function rankDataStoreVectors(
	connectionString: string,
	baseIds: readonly string[],
	queryEmbedding: readonly number[],
): Promise<RankedItem[]> {
	const rows = await findDataStoreVectorRows(connectionString, baseIds);
	return rows
		.filter((row) => row.embedding.length === queryEmbedding.length)
		.map((row) => ({
			id: row.chunkId,
			score: cosineSimilarity(queryEmbedding, row.embedding),
		}))
		.filter((item) => item.score > 0.05)
		.sort((left, right) => right.score - left.score)
		.slice(0, RECALL_LIMIT);
}

/**
 * 混合检索：
 * - 关键词召回：平台 base 在平台 Postgres 内打分；工作区配置 data-store 时在自定义 Postgres 内打分
 * - 向量召回：平台 base 读平台向量；工作区优先走外部 vector-store（pgvector / Qdrant / Milvus / Weaviate / Pinecone），
 *   未配置时退回 data-store 或平台向量列
 * - 图谱召回：工作区配置 Neo4j 时按检索词命中数量作为第三路召回
 * 多路结果经 RRF 融合后截断 topK，外部存储异常自动降级，不阻塞问答。
 */
export async function retrieveKnowledgeChunks(
	input: RetrieveKnowledgeInput,
): Promise<RetrieveKnowledgeResult> {
	const searchTerms = deriveSearchTerms(input.query);
	const workspaceSet = new Set(input.workspaceBaseIds ?? input.baseIds);
	const workspaceBaseIds = input.baseIds.filter((id) => workspaceSet.has(id));
	const platformBaseIds = input.baseIds.filter((id) => !workspaceSet.has(id));
	const dataStoreUrl = input.storage?.dataStoreUrl ?? null;
	const platformKeywordBaseIds = dataStoreUrl
		? platformBaseIds
		: [...platformBaseIds, ...workspaceBaseIds];
	const externalKeywordBaseIds = dataStoreUrl ? workspaceBaseIds : [];

	const [platformKeywordHits, externalKeywordHits] = await Promise.all([
		platformKeywordBaseIds.length > 0
			? rankKeywordChunks({
					baseIds: platformKeywordBaseIds,
					query: input.query,
					terms: searchTerms,
					limit: RECALL_LIMIT,
				})
			: Promise.resolve([]),
		externalKeywordBaseIds.length > 0 && dataStoreUrl
			? rankKeywordChunksInDataStore(dataStoreUrl, {
					baseIds: externalKeywordBaseIds,
					query: input.query,
					terms: searchTerms,
					limit: RECALL_LIMIT,
				}).catch((error) => {
					warnDegrade("data-store 关键词检索", error);
					return [];
				})
			: Promise.resolve([]),
	]);
	const keywordRanked: RankedItem[] = [
		...platformKeywordHits,
		...externalKeywordHits,
	]
		.sort((left, right) => right.score - left.score)
		.slice(0, RECALL_LIMIT)
		.map((hit) => ({ id: hit.chunkId, score: hit.score }));

	let vectorRanked: RankedItem[] = [];
	const queryEmbedding = input.queryEmbedding ?? null;
	if (queryEmbedding && queryEmbedding.length > 0) {
		const tasks: Array<Promise<RankedItem[]>> = [];
		if (platformBaseIds.length > 0) {
			tasks.push(rankPlatformVectors(platformBaseIds, queryEmbedding));
		}
		if (workspaceBaseIds.length > 0) {
			let vectorAdapter: ReturnType<typeof createVectorStoreAdapterFromUrl> =
				null;
			try {
				vectorAdapter = createVectorStoreAdapterFromUrl(
					input.storage?.vectorStoreUrl,
				);
			} catch (error) {
				warnDegrade("vector-store 连接串解析", error);
			}
			if (vectorAdapter) {
				tasks.push(
					vectorAdapter
						.search({
							embedding: queryEmbedding,
							baseIds: workspaceBaseIds,
							limit: RECALL_LIMIT,
						})
						.then((hits) =>
							hits.map((hit) => ({ id: hit.chunkId, score: hit.score })),
						)
						.catch((error) => {
							warnDegrade("vector-store 向量检索", error);
							return [];
						}),
				);
			} else if (dataStoreUrl) {
				tasks.push(
					rankDataStoreVectors(
						dataStoreUrl,
						workspaceBaseIds,
						queryEmbedding,
					).catch((error) => {
						warnDegrade("data-store 向量检索", error);
						return [];
					}),
				);
			} else {
				tasks.push(rankPlatformVectors(workspaceBaseIds, queryEmbedding));
			}
		}
		const vectorLists = await Promise.all(tasks);
		const scoreById = new Map<string, number>();
		for (const item of vectorLists.flat()) {
			const previous = scoreById.get(item.id) ?? 0;
			if (item.score > previous) scoreById.set(item.id, item.score);
		}
		vectorRanked = [...scoreById.entries()]
			.map(([id, score]) => ({ id, score }))
			.filter((item) => item.score > 0.05)
			.sort((left, right) => right.score - left.score)
			.slice(0, RECALL_LIMIT);
	}

	let graphRanked: RankedItem[] = [];
	const graphTerms = extractQueryGraphTerms(input.query);
	if (graphTerms.length > 0) {
		let graphAdapter: ReturnType<typeof createGraphStoreAdapterFromUrl> = null;
		try {
			graphAdapter = createGraphStoreAdapterFromUrl(
				input.storage?.graphStoreUrl,
			);
		} catch (error) {
			warnDegrade("graph-store 连接串解析", error);
		}
		if (graphAdapter && workspaceBaseIds.length > 0) {
			try {
				const hits = await graphAdapter.search({
					terms: graphTerms,
					baseIds: workspaceBaseIds,
					limit: RECALL_LIMIT,
				});
				graphRanked = hits.map((hit) => ({
					id: hit.chunkId,
					score: hit.score,
				}));
			} catch (error) {
				warnDegrade("graph-store 图谱召回", error);
			}
		}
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
	if (graphRanked.length > 0) {
		lists.push(graphRanked);
		weights.push(0.9);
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
	const byId = new Map<string, RetrievalCandidate>();
	const platformCandidates = await getRetrievalCandidatesByIds(selectedIds);
	for (const candidate of platformCandidates) {
		byId.set(candidate.chunkId, candidate);
	}
	const missingIds = selectedIds.filter((id) => !byId.has(id));
	if (missingIds.length > 0 && dataStoreUrl) {
		try {
			const externalCandidates = await getDataStoreCandidatesByIds(
				dataStoreUrl,
				missingIds,
			);
			for (const candidate of externalCandidates) {
				byId.set(candidate.chunkId, candidate);
			}
		} catch (error) {
			warnDegrade("data-store 正文回取", error);
		}
	}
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
