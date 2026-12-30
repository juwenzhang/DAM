import { randomUUID } from "node:crypto";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	KnowledgeBaseScope,
	KnowledgeDocumentStatus,
	Prisma,
} from "@dam/server-kit/generated/prisma/client";
import { replaceDataStoreDocumentChunks } from "./data-store.server";

export const PLATFORM_BASE_SLUG = "platform";
export const DEFAULT_WORKSPACE_NAME = "默认工作区";

export interface UpsertChunkInput {
	content: string;
	headingPath: string;
	blockType: string;
	page?: number | null;
	tokenCount: number;
	contentHash: string;
	embedding?: number[];
	embeddingModel?: string | null;
	metadata?: Prisma.InputJsonValue;
}

export interface UpsertDocumentInput {
	baseId: string;
	sourceKey: string;
	title: string;
	sourceType: string;
	fileName?: string | null;
	sourceUrl?: string | null;
	contentHash: string;
	metadata?: Prisma.InputJsonValue;
	chunks: readonly UpsertChunkInput[];
	/** 配置了自定义 data-store 时，分块正文写入该 Postgres 而非平台库 */
	externalDataStoreUrl?: string | null;
}

export async function ensurePlatformBase() {
	const prisma = getPrisma();
	return prisma.knowledgeBase.upsert({
		where: { slug: PLATFORM_BASE_SLUG },
		update: {},
		create: {
			scope: KnowledgeBaseScope.PLATFORM,
			slug: PLATFORM_BASE_SLUG,
			name: "平台知识库",
			description:
				"站点已发布的公开内容：博客、项目、经历、站点资料与照片元数据",
		},
	});
}

export async function findPlatformBase() {
	const prisma = getPrisma();
	return prisma.knowledgeBase.findUnique({
		where: { slug: PLATFORM_BASE_SLUG },
	});
}

// ───────────────────────── RAG 工作区 ─────────────────────────

export async function findWorkspaceById(workspaceId: string) {
	const prisma = getPrisma();
	return prisma.ragWorkspace.findUnique({ where: { id: workspaceId } });
}

export async function listWorkspacesByOwner(userId: string) {
	const prisma = getPrisma();
	return prisma.ragWorkspace.findMany({
		where: { ownerUserId: userId },
		orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
	});
}

export async function ensureDefaultWorkspace(userId: string) {
	const prisma = getPrisma();
	const existing = await prisma.ragWorkspace.findFirst({
		where: { ownerUserId: userId },
		orderBy: [{ isDefault: "desc" }, { createdAt: "asc" }],
	});
	if (existing) return existing;
	return prisma.ragWorkspace.create({
		data: {
			ownerUserId: userId,
			name: DEFAULT_WORKSPACE_NAME,
			isDefault: true,
		},
	});
}

export async function countWorkspacesByOwner(userId: string): Promise<number> {
	const prisma = getPrisma();
	return prisma.ragWorkspace.count({ where: { ownerUserId: userId } });
}

export async function createWorkspaceRow(userId: string, name: string) {
	const prisma = getPrisma();
	return prisma.ragWorkspace.create({
		data: { ownerUserId: userId, name, isDefault: false },
	});
}

export async function updateWorkspaceNameRow(
	workspaceId: string,
	name: string,
) {
	const prisma = getPrisma();
	return prisma.ragWorkspace.update({
		where: { id: workspaceId },
		data: { name },
	});
}

export async function updateWorkspaceConfigRow(
	workspaceId: string,
	config: Prisma.InputJsonValue,
) {
	const prisma = getPrisma();
	return prisma.ragWorkspace.update({
		where: { id: workspaceId },
		data: { config },
	});
}

export async function deleteWorkspaceRow(
	workspaceId: string,
	userId: string,
): Promise<void> {
	const prisma = getPrisma();
	await prisma.$transaction(async (tx) => {
		// 个人知识库没有外键关联 workspace，需要一起清理
		await tx.knowledgeBase.deleteMany({
			where: {
				workspaceId,
				scope: KnowledgeBaseScope.PERSONAL,
				ownerUserId: userId,
			},
		});
		await tx.ragWorkspace.delete({ where: { id: workspaceId } });
	});
}

export async function ensureWorkspacePrimaryDefault(userId: string) {
	const prisma = getPrisma();
	const remaining = await prisma.ragWorkspace.findFirst({
		where: { ownerUserId: userId },
		orderBy: { createdAt: "asc" },
	});
	if (!remaining) return;
	if (!remaining.isDefault) {
		await prisma.ragWorkspace.update({
			where: { id: remaining.id },
			data: { isDefault: true },
		});
	}
}

export async function findOrCreateWorkspaceBase(
	workspaceId: string,
	userId: string,
) {
	const prisma = getPrisma();
	const existing = await prisma.knowledgeBase.findFirst({
		where: {
			scope: KnowledgeBaseScope.PERSONAL,
			workspaceId,
			ownerUserId: userId,
		},
		orderBy: { createdAt: "asc" },
	});
	if (existing) return existing;
	return prisma.knowledgeBase.create({
		data: {
			scope: KnowledgeBaseScope.PERSONAL,
			ownerUserId: userId,
			workspaceId,
			name: "工作区知识库",
			description: "该工作区上传的个人文档，仅本人可检索",
		},
	});
}

export async function listWorkspaceBases(userId: string) {
	const prisma = getPrisma();
	return prisma.knowledgeBase.findMany({
		where: {
			scope: KnowledgeBaseScope.PERSONAL,
			ownerUserId: userId,
			workspaceId: { not: null },
		},
		include: { documents: { orderBy: { updatedAt: "desc" } } },
	});
}

export async function listBaseDocuments(baseId: string) {
	const prisma = getPrisma();
	return prisma.knowledgeDocument.findMany({
		where: { baseId },
		orderBy: { updatedAt: "desc" },
	});
}

export async function findDocumentById(documentId: string) {
	const prisma = getPrisma();
	return prisma.knowledgeDocument.findUnique({
		where: { id: documentId },
		include: { base: true },
	});
}

export async function deleteDocumentById(documentId: string) {
	const prisma = getPrisma();
	await prisma.knowledgeDocument.delete({ where: { id: documentId } });
}

export async function getBaseChunkCount(baseId: string): Promise<number> {
	const prisma = getPrisma();
	return prisma.knowledgeChunk.count({ where: { baseId } });
}

export async function getChunkCountsByBase(
	baseIds: readonly string[],
): Promise<Map<string, number>> {
	const map = new Map<string, number>();
	if (baseIds.length === 0) return map;
	const prisma = getPrisma();
	const rows = await prisma.knowledgeChunk.groupBy({
		by: ["baseId"],
		where: { baseId: { in: [...baseIds] } },
		_count: { _all: true },
	});
	for (const row of rows) {
		map.set(row.baseId, row._count._all);
	}
	return map;
}

export interface ExistingDocumentState {
	contentHash: string;
	embeddingModel: string | null;
}

export async function getExistingDocumentStates(
	baseId: string,
): Promise<Map<string, ExistingDocumentState>> {
	const prisma = getPrisma();
	const rows = await prisma.knowledgeDocument.findMany({
		where: { baseId },
		select: { sourceKey: true, contentHash: true, metadata: true },
	});
	const map = new Map<string, ExistingDocumentState>();
	for (const row of rows) {
		const metadata =
			row.metadata && typeof row.metadata === "object"
				? (row.metadata as Record<string, unknown>)
				: {};
		const embeddingModel =
			typeof metadata.embeddingModel === "string"
				? metadata.embeddingModel
				: null;
		map.set(row.sourceKey, { contentHash: row.contentHash, embeddingModel });
	}
	return map;
}

export async function pruneBaseDocuments(
	baseId: string,
	keepSourceKeys: readonly string[],
): Promise<number> {
	const prisma = getPrisma();
	const result = await prisma.knowledgeDocument.deleteMany({
		where: {
			baseId,
			...(keepSourceKeys.length > 0
				? { sourceKey: { notIn: [...keepSourceKeys] } }
				: {}),
		},
	});
	return result.count;
}

export async function upsertKnowledgeDocument(
	input: UpsertDocumentInput,
): Promise<{ documentId: string; chunkCount: number; chunkIds: string[] }> {
	const prisma = getPrisma();
	const chunkIds = input.chunks.map(() => randomUUID());
	const result = await prisma.$transaction(
		async (tx) => {
			const existing = await tx.knowledgeDocument.findUnique({
				where: {
					baseId_sourceKey: {
						baseId: input.baseId,
						sourceKey: input.sourceKey,
					},
				},
				select: { id: true },
			});
			let documentId: string;
			if (existing) {
				await tx.knowledgeDocument.update({
					where: { id: existing.id },
					data: {
						title: input.title,
						sourceType: input.sourceType,
						fileName: input.fileName ?? null,
						sourceUrl: input.sourceUrl ?? null,
						contentHash: input.contentHash,
						status: KnowledgeDocumentStatus.READY,
						errorMessage: null,
						chunkCount: input.chunks.length,
						metadata: input.metadata ?? {},
					},
				});
				documentId = existing.id;
				await tx.knowledgeChunk.deleteMany({ where: { documentId } });
			} else {
				const created = await tx.knowledgeDocument.create({
					data: {
						baseId: input.baseId,
						sourceKey: input.sourceKey,
						title: input.title,
						sourceType: input.sourceType,
						fileName: input.fileName ?? null,
						sourceUrl: input.sourceUrl ?? null,
						contentHash: input.contentHash,
						status: KnowledgeDocumentStatus.READY,
						chunkCount: input.chunks.length,
						metadata: input.metadata ?? {},
					},
					select: { id: true },
				});
				documentId = created.id;
			}
			if (input.chunks.length > 0 && !input.externalDataStoreUrl) {
				await tx.knowledgeChunk.createMany({
					data: input.chunks.map((chunk, index) => ({
						id: chunkIds[index],
						documentId,
						baseId: input.baseId,
						chunkIndex: index,
						content: chunk.content,
						headingPath: chunk.headingPath,
						blockType: chunk.blockType,
						page: chunk.page ?? null,
						tokenCount: chunk.tokenCount,
						contentHash: chunk.contentHash,
						embedding: chunk.embedding ?? [],
						embeddingModel: chunk.embeddingModel ?? null,
						metadata: chunk.metadata ?? {},
					})),
				});
			}
			return { documentId, chunkCount: input.chunks.length };
		},
		{ timeout: 30_000 },
	);
	if (input.externalDataStoreUrl && input.chunks.length > 0) {
		try {
			await replaceDataStoreDocumentChunks(input.externalDataStoreUrl, {
				baseId: input.baseId,
				documentId: result.documentId,
				chunks: input.chunks.map((chunk, index) => ({
					chunkId: chunkIds[index] ?? "",
					baseId: input.baseId,
					documentId: result.documentId,
					chunkIndex: index,
					content: chunk.content,
					headingPath: chunk.headingPath,
					page: chunk.page ?? null,
					embedding: chunk.embedding ?? null,
					title: input.title,
					sourceType: input.sourceType,
					sourceUrl: input.sourceUrl ?? null,
				})),
			});
		} catch (error) {
			// 自定义 data-store 写入失败时回滚平台文档记录，避免产生空文档
			await prisma.knowledgeDocument
				.delete({ where: { id: result.documentId } })
				.catch(() => undefined);
			throw error;
		}
	}
	return { ...result, chunkIds };
}

export interface RetrievalCandidate {
	chunkId: string;
	documentId: string;
	content: string;
	headingPath: string;
	page: number | null;
	title: string;
	sourceType: string;
	sourceUrl: string | null;
}

export interface KeywordSearchHit {
	chunkId: string;
	score: number;
}

export interface VectorSearchRow {
	chunkId: string;
	embedding: number[];
}

const CANDIDATE_DOCUMENT_SELECT = {
	title: true,
	sourceType: true,
	sourceUrl: true,
} as const;

function escapeLikePattern(value: string): string {
	return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function isCjkTerm(term: string): boolean {
	const code = term.codePointAt(0) ?? 0;
	return (
		(code >= 0x3400 && code <= 0x9fff) || (code >= 0xf900 && code <= 0xfaff)
	);
}

/**
 * 关键词召回：在数据库内完成 LIKE 过滤与打分，只回传 id 与分数。
 * 远程 Postgres 下传输正文代价很高，正文与元数据只对最终入选的 chunk 按 id 回取。
 */
export async function rankKeywordChunks(input: {
	baseIds: readonly string[];
	query: string;
	terms: readonly string[];
	limit?: number;
}): Promise<KeywordSearchHit[]> {
	if (input.baseIds.length === 0) return [];
	const normalizedQuery = input.query.trim().toLowerCase();
	const terms = input.terms.slice(0, 32);
	if (!normalizedQuery && terms.length === 0) return [];
	const prisma = getPrisma();
	const textSql = Prisma.sql`LOWER(CONCAT_WS(E'\\n', d.title, c.heading_path, c.content))`;
	const matchConditions: Prisma.Sql[] = [];
	const scoreParts: Prisma.Sql[] = [];
	if (normalizedQuery.length >= 2) {
		const pattern = `%${escapeLikePattern(normalizedQuery)}%`;
		matchConditions.push(Prisma.sql`text LIKE ${pattern}`);
		scoreParts.push(
			Prisma.sql`(CASE WHEN text LIKE ${pattern} THEN 6 ELSE 0 END)`,
		);
	}
	for (const term of terms) {
		const pattern = `%${escapeLikePattern(term)}%`;
		matchConditions.push(Prisma.sql`text LIKE ${pattern}`);
		const weight = isCjkTerm(term) ? 1 : Math.min(4, term.length / 2);
		scoreParts.push(
			Prisma.sql`LEAST((LENGTH(text) - LENGTH(REPLACE(text, ${term}, ''))) / LENGTH(${term}), 5) * CAST(${weight} AS double precision)`,
		);
	}
	if (matchConditions.length === 0 || scoreParts.length === 0) return [];
	const scoreSql = Prisma.sql`(${Prisma.join(scoreParts, " + ")})`;
	const rows = await prisma.$queryRaw<
		Array<{ id: string; score: number | string }>
	>(
		Prisma.sql`
			WITH candidates AS (
				SELECT c.id AS id, ${textSql} AS text
				FROM knowledge_chunks c
				JOIN knowledge_documents d ON d.id = c.document_id
				WHERE c.base_id IN (${Prisma.join([...input.baseIds])})
			)
			SELECT id, CAST(${scoreSql} AS double precision) AS score
			FROM candidates
			WHERE ${Prisma.join(matchConditions, " OR ")}
			ORDER BY score DESC
			LIMIT ${input.limit ?? 60}
		`,
	);
	return rows.map((row) => ({
		chunkId: row.id,
		score: Number(row.score),
	}));
}

/** 向量检索只需 id 与向量列，只加载非空且维度匹配的向量 */
export async function findVectorCandidates(
	baseIds: readonly string[],
	dimension?: number,
): Promise<VectorSearchRow[]> {
	if (baseIds.length === 0) return [];
	const rows = await getPrisma().$queryRaw<
		Array<{ id: string; embedding: number[] | null }>
	>(
		Prisma.sql`
			SELECT id, embedding FROM knowledge_chunks
			WHERE base_id IN (${Prisma.join([...baseIds])})
				AND array_length(embedding, 1) IS NOT NULL
				${
					dimension
						? Prisma.sql`AND array_length(embedding, 1) = ${dimension}`
						: Prisma.sql``
				}
			LIMIT 4000
		`,
	);
	return rows.map((row) => ({
		chunkId: row.id,
		embedding: Array.isArray(row.embedding) ? row.embedding.map(Number) : [],
	}));
}

export async function getRetrievalCandidatesByIds(
	ids: readonly string[],
): Promise<RetrievalCandidate[]> {
	if (ids.length === 0) return [];
	const rows = await getPrisma().knowledgeChunk.findMany({
		where: { id: { in: [...ids] } },
		select: {
			id: true,
			documentId: true,
			content: true,
			headingPath: true,
			page: true,
			document: { select: CANDIDATE_DOCUMENT_SELECT },
		},
	});
	return rows.map((row) => ({
		chunkId: row.id,
		documentId: row.documentId,
		content: row.content,
		headingPath: row.headingPath,
		page: row.page,
		title: row.document.title,
		sourceType: row.document.sourceType,
		sourceUrl: row.document.sourceUrl,
	}));
}

export async function createKnowledgeQueryLog(input: {
	userId?: string | null;
	workspaceId?: string | null;
	question: string;
	scope: string;
	answer: string;
	citations: unknown;
	citationsCount?: number;
	retrievalMode: string;
	chatUsed?: boolean;
	latencyMs: number;
}): Promise<void> {
	try {
		const prisma = getPrisma();
		await prisma.knowledgeQueryLog.create({
			data: {
				userId: input.userId ?? null,
				workspaceId: input.workspaceId ?? null,
				question: input.question,
				scope: input.scope,
				answer: input.answer,
				citations: input.citations as Prisma.InputJsonValue,
				citationsCount: input.citationsCount ?? 0,
				retrievalMode: input.retrievalMode,
				chatUsed: input.chatUsed ?? false,
				latencyMs: input.latencyMs,
			},
		});
	} catch (error) {
		console.warn(
			"[knowledge] 记录提问日志失败：",
			error instanceof Error ? error.message : error,
		);
	}
}
