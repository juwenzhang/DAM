import type { RagGraphStoreDriver } from "@dam/contracts/knowledge/knowledge";
import { deriveSearchTerms } from "@dam/domain/knowledge/ranking";
import { type ParsedGraphStore, parseStorageUrl } from "./storage-urls";

/**
 * 图谱存储（Neo4j HTTP 接口）：把分块与检索词写入图结构，
 * 检索时按词命中数量返回相关分块，作为 RRF 融合的第三路召回。
 * Neo4j Aura 使用 Query API（/query/v2，HTTPS 443），自建实例优先使用
 * 兼容的 /tx/commit，遇到旧接口不可用时自动回退 Query API。
 */

export interface GraphChunkRecord {
	chunkId: string;
	baseId: string;
	workspaceId: string | null;
	documentId: string;
	title: string;
	headingPath: string;
	page: number | null;
	content: string;
}

export interface GraphSearchHit {
	chunkId: string;
	score: number;
}

export interface GraphStoreAdapter {
	driver: RagGraphStoreDriver;
	replaceDocumentChunks(input: {
		baseId: string;
		workspaceId: string | null;
		documentId: string;
		chunks: readonly GraphChunkRecord[];
	}): Promise<void>;
	deleteDocument(documentId: string): Promise<void>;
	deleteBases(baseIds: readonly string[]): Promise<void>;
	search(input: {
		terms: readonly string[];
		baseIds: readonly string[];
		limit: number;
	}): Promise<GraphSearchHit[]>;
	ping(): Promise<void>;
}

interface CypherStatement {
	statement: string;
	parameters?: Record<string, unknown>;
}

const MAX_INDEX_TERMS_PER_CHUNK = 40;
const CONTENT_TERM_WINDOW = 1200;

function normalizeTerm(term: string): string | null {
	const value = term.trim().toLowerCase();
	if (value.length < 2 || value.length > 32) return null;
	return value;
}

/** 从分块文本抽取写入图谱的检索词（去重、限长） */
export function extractGraphTerms(input: {
	title?: string;
	headingPath?: string;
	content: string;
}): string[] {
	const seen = new Set<string>();
	const terms: string[] = [];
	const sources = [
		input.title ?? "",
		input.headingPath ?? "",
		input.content.slice(0, CONTENT_TERM_WINDOW),
	];
	for (const source of sources) {
		for (const raw of deriveSearchTerms(source)) {
			const term = normalizeTerm(raw);
			if (!term || seen.has(term)) continue;
			seen.add(term);
			terms.push(term);
			if (terms.length >= MAX_INDEX_TERMS_PER_CHUNK) return terms;
		}
	}
	return terms;
}

export function extractQueryGraphTerms(query: string): string[] {
	const terms: string[] = [];
	const seen = new Set<string>();
	for (const raw of deriveSearchTerms(query)) {
		const term = normalizeTerm(raw);
		if (!term || seen.has(term)) continue;
		seen.add(term);
		terms.push(term);
		if (terms.length >= 24) break;
	}
	return terms;
}

function isAuraHost(parsed: ParsedGraphStore): boolean {
	const host = (parsed.host ?? "").split(":")[0] ?? "";
	return /\.databases\.neo4j\.io$/i.test(host);
}

function authHeader(parsed: ParsedGraphStore): string {
	const auth = Buffer.from(`${parsed.username}:${parsed.password}`).toString(
		"base64",
	);
	return `Basic ${auth}`;
}

function throwIfNeo4jErrors(
	payload: { errors?: Array<{ code?: string; message?: string }> } | null,
): void {
	if (payload?.errors && payload.errors.length > 0) {
		const first = payload.errors[0];
		throw new Error(`Neo4j 返回错误：${first?.message ?? "未知错误"}`);
	}
}

async function runLegacyStatements(
	parsed: ParsedGraphStore,
	statements: readonly CypherStatement[],
): Promise<Array<Record<string, unknown>>> {
	const response = await fetch(`${parsed.endpoint}/tx/commit`, {
		method: "POST",
		headers: {
			"Content-Type": "application/json",
			Accept: "application/json",
			Authorization: authHeader(parsed),
		},
		body: JSON.stringify({ statements }),
		signal: AbortSignal.timeout(15_000),
	});
	if (!response.ok) {
		throw new Error(`Neo4j 请求失败（HTTP ${response.status}）`);
	}
	const payload = (await response.json()) as {
		errors?: Array<{ code?: string; message?: string }>;
		results?: Array<{
			columns?: string[];
			data?: Array<{ row?: unknown[] }>;
		}>;
	};
	throwIfNeo4jErrors(payload);
	const result = payload.results?.[0];
	if (!result?.data) return [];
	const columns = result.columns ?? [];
	return result.data.map((item) => {
		const record: Record<string, unknown> = {};
		const row = item.row ?? [];
		for (let index = 0; index < row.length; index += 1) {
			record[columns[index] ?? String(index)] = row[index];
		}
		return record;
	});
}

function extractQueryApiRows(
	payload: {
		data?: { fields?: unknown[]; values?: unknown[][] };
	} | null,
): Array<Record<string, unknown>> {
	const data = payload?.data;
	if (!data || !Array.isArray(data.values)) return [];
	const fields = (data.fields ?? []).map((field) => String(field));
	return data.values.map((values) => {
		const record: Record<string, unknown> = {};
		const row = Array.isArray(values) ? values : [];
		for (let index = 0; index < row.length; index += 1) {
			record[fields[index] ?? String(index)] = row[index];
		}
		return record;
	});
}

async function runQueryApiStatements(
	parsed: ParsedGraphStore,
	statements: readonly CypherStatement[],
): Promise<Array<Record<string, unknown>>> {
	let rows: Array<Record<string, unknown>> = [];
	for (const statement of statements) {
		const response = await fetch(`${parsed.endpoint}/query/v2`, {
			method: "POST",
			headers: {
				"Content-Type": "application/json",
				Accept: "application/json",
				Authorization: authHeader(parsed),
			},
			body: JSON.stringify({
				// Query API 不允许 Cypher 字符串里出现字面换行
				statement: statement.statement.replace(/\s+/g, " ").trim(),
				...(statement.parameters ? { parameters: statement.parameters } : {}),
			}),
			signal: AbortSignal.timeout(15_000),
		});
		const text = await response.text();
		let payload: unknown = null;
		if (text) {
			try {
				payload = JSON.parse(text);
			} catch {
				payload = null;
			}
		}
		if (!response.ok) {
			const errorPayload = payload as {
				errors?: Array<{ code?: string; message?: string }>;
			} | null;
			const detail = errorPayload?.errors?.[0]?.message;
			throw new Error(
				`Neo4j 请求失败（HTTP ${response.status}）${detail ? `：${detail}` : ""}`,
			);
		}
		const structured = payload as {
			errors?: Array<{ code?: string; message?: string }>;
			data?: { fields?: unknown[]; values?: unknown[][] };
		} | null;
		throwIfNeo4jErrors(structured);
		rows = extractQueryApiRows(structured);
	}
	return rows;
}

async function runStatements(
	parsed: ParsedGraphStore,
	statements: readonly CypherStatement[],
): Promise<Array<Record<string, unknown>>> {
	if (isAuraHost(parsed)) {
		return runQueryApiStatements(parsed, statements);
	}
	try {
		return await runLegacyStatements(parsed, statements);
	} catch (error) {
		// Neo4j 5.26+ 逐步弃用 /tx/commit，旧接口不可用时回退 Query API
		const message = error instanceof Error ? error.message : "";
		if (/Neo4j 请求失败（HTTP (404|405|410)）/.test(message)) {
			return runQueryApiStatements(parsed, statements);
		}
		throw error;
	}
}

export function createGraphStoreAdapter(
	parsed: ParsedGraphStore,
): GraphStoreAdapter {
	return {
		driver: parsed.driver,
		replaceDocumentChunks: async (input) => {
			const statements: CypherStatement[] = [];
			if (input.chunks.length > 0) {
				statements.push({
					statement: `
						UNWIND $chunks AS row
						MERGE (c:DamChunk {id: row.chunkId})
						SET c.baseId = $baseId,
							c.workspaceId = $workspaceId,
							c.documentId = $documentId,
							c.title = row.title,
							c.headingPath = row.headingPath,
							c.page = row.page
					`,
					parameters: {
						baseId: input.baseId,
						workspaceId: input.workspaceId,
						documentId: input.documentId,
						chunks: input.chunks.map((chunk) => ({
							chunkId: chunk.chunkId,
							title: chunk.title,
							headingPath: chunk.headingPath,
							page: chunk.page,
						})),
					},
				});
				const withTerms = input.chunks
					.map((chunk) => ({
						chunkId: chunk.chunkId,
						terms: extractGraphTerms(chunk),
					}))
					.filter((chunk) => chunk.terms.length > 0);
				if (withTerms.length > 0) {
					statements.push({
						statement: `
							UNWIND $chunks AS row
							MATCH (c:DamChunk {id: row.chunkId})
							UNWIND row.terms AS term
							MERGE (t:DamTerm {baseId: $baseId, name: term})
							MERGE (c)-[:MENTIONS]->(t)
						`,
						parameters: {
							baseId: input.baseId,
							chunks: withTerms,
						},
					});
				}
			}
			statements.unshift({
				statement:
					"MATCH (c:DamChunk {documentId: $documentId}) DETACH DELETE c",
				parameters: { documentId: input.documentId },
			});
			await runStatements(parsed, statements);
		},
		deleteDocument: async (documentId) => {
			await runStatements(parsed, [
				{
					statement:
						"MATCH (c:DamChunk {documentId: $documentId}) DETACH DELETE c",
					parameters: { documentId },
				},
			]);
		},
		deleteBases: async (baseIds) => {
			if (baseIds.length === 0) return;
			await runStatements(parsed, [
				{
					statement:
						"MATCH (c:DamChunk) WHERE c.baseId IN $baseIds DETACH DELETE c",
					parameters: { baseIds: [...baseIds] },
				},
				{
					statement:
						"MATCH (t:DamTerm) WHERE t.baseId IN $baseIds AND NOT (t)<-[:MENTIONS]-() DELETE t",
					parameters: { baseIds: [...baseIds] },
				},
			]);
		},
		search: async (input) => {
			if (input.baseIds.length === 0 || input.terms.length === 0) return [];
			const rows = await runStatements(parsed, [
				{
					statement: `
						UNWIND $terms AS term
						MATCH (t:DamTerm {name: term})
						WHERE t.baseId IN $baseIds
						MATCH (c:DamChunk)-[:MENTIONS]->(t)
						WHERE c.baseId = t.baseId
						WITH c.id AS chunkId, count(DISTINCT t.name) AS hits
						RETURN chunkId, hits
						ORDER BY hits DESC
						LIMIT $limit
					`,
					parameters: {
						terms: [...input.terms],
						baseIds: [...input.baseIds],
						limit: Math.max(1, Math.min(200, Math.round(input.limit))),
					},
				},
			]);
			return rows
				.filter((row) => typeof row.chunkId === "string")
				.map((row) => ({
					chunkId: String(row.chunkId),
					score: Number(row.hits ?? 0),
				}));
		},
		ping: async () => {
			await runStatements(parsed, [{ statement: "RETURN 1 AS ok" }]);
		},
	};
}

export function createGraphStoreAdapterFromUrl(
	rawUrl: string | null | undefined,
): GraphStoreAdapter | null {
	if (!rawUrl?.trim()) return null;
	const parsed = parseStorageUrl("graph", rawUrl);
	if (parsed.kind !== "graph") return null;
	return createGraphStoreAdapter(parsed);
}
