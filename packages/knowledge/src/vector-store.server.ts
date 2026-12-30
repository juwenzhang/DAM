import type { RagVectorStoreDriver } from "@dam/contracts/knowledge/knowledge";
import { withPgClient } from "./pg.server";
import {
	DEFAULT_VECTOR_COLLECTION,
	type ParsedVectorStore,
	parseStorageUrl,
} from "./storage-urls";

export interface VectorChunkRecord {
	chunkId: string;
	baseId: string;
	documentId: string;
	workspaceId: string | null;
	embedding: number[];
}

export interface VectorSearchHit {
	chunkId: string;
	score: number;
}

export interface VectorSearchQuery {
	embedding: readonly number[];
	baseIds: readonly string[];
	limit: number;
}

export interface VectorStoreAdapter {
	driver: RagVectorStoreDriver;
	ensure(dimension: number): Promise<void>;
	upsert(records: readonly VectorChunkRecord[]): Promise<void>;
	deleteDocument(documentId: string): Promise<void>;
	deleteBases(baseIds: readonly string[]): Promise<void>;
	search(query: VectorSearchQuery): Promise<VectorSearchHit[]>;
	ping(): Promise<void>;
}

interface HttpResult {
	status: number;
	text: string;
	json: unknown;
}

async function httpRequest(
	url: string,
	init: RequestInit,
	timeoutMs = 12_000,
): Promise<HttpResult> {
	const response = await fetch(url, {
		...init,
		signal: AbortSignal.timeout(timeoutMs),
	});
	const text = await response.text();
	let json: unknown = null;
	if (text) {
		try {
			json = JSON.parse(text);
		} catch {
			json = null;
		}
	}
	return { status: response.status, text, json };
}

function ensureOk(result: HttpResult, label: string): void {
	if (result.status < 200 || result.status >= 300) {
		const detail = result.text ? `：${result.text.slice(0, 160)}` : "";
		throw new Error(`${label} 请求失败（HTTP ${result.status}）${detail}`);
	}
}

function jsonBody(value: unknown): string {
	return JSON.stringify(value);
}

// ───────────────────────── pgvector ─────────────────────────

const PGVECTOR_TABLE = "dam_rag_vectors";

function pgvectorAdapter(connectionString: string): VectorStoreAdapter {
	const ensure = async (): Promise<void> => {
		await withPgClient(connectionString, async (client) => {
			try {
				await client.query("CREATE EXTENSION IF NOT EXISTS vector");
			} catch (error) {
				const message = error instanceof Error ? error.message : "";
				if (/extension|permission|vector/i.test(message)) {
					throw new Error(
						"pgvector 扩展不可用：请在数据库中启用 vector 扩展（CREATE EXTENSION vector）",
					);
				}
				throw error;
			}
			await client.query(
				`CREATE TABLE IF NOT EXISTS ${PGVECTOR_TABLE} (
					chunk_id text PRIMARY KEY,
					base_id text NOT NULL,
					document_id text NOT NULL,
					workspace_id text,
					dimension integer NOT NULL,
					embedding vector NOT NULL
				)`,
			);
			await client.query(
				`CREATE INDEX IF NOT EXISTS ${PGVECTOR_TABLE}_base_idx ON ${PGVECTOR_TABLE} (base_id)`,
			);
			await client.query(
				`CREATE INDEX IF NOT EXISTS ${PGVECTOR_TABLE}_doc_idx ON ${PGVECTOR_TABLE} (document_id)`,
			);
		});
	};
	return {
		driver: "pgvector",
		ensure: async () => {
			await ensure();
		},
		upsert: async (records) => {
			if (records.length === 0) return;
			await ensure();
			const byDimension = new Map<number, VectorChunkRecord[]>();
			for (const record of records) {
				const list = byDimension.get(record.embedding.length) ?? [];
				list.push(record);
				byDimension.set(record.embedding.length, list);
			}
			for (const [dimension, list] of byDimension) {
				await withPgClient(connectionString, async (client) => {
					const params: unknown[] = [];
					const rows: string[] = [];
					for (const record of list) {
						const values = [
							record.chunkId,
							record.baseId,
							record.documentId,
							record.workspaceId,
							dimension,
							`[${record.embedding.join(",")}]`,
						];
						const start = params.length;
						for (const value of values) params.push(value);
						rows.push(
							`(${values.map((_, index) => (index === 5 ? `$${start + index + 1}::vector` : `$${start + index + 1}`)).join(", ")})`,
						);
					}
					await client.query(
						`INSERT INTO ${PGVECTOR_TABLE} (chunk_id, base_id, document_id, workspace_id, dimension, embedding)
							VALUES ${rows.join(", ")}
							ON CONFLICT (chunk_id) DO UPDATE SET
								base_id = EXCLUDED.base_id,
								document_id = EXCLUDED.document_id,
								workspace_id = EXCLUDED.workspace_id,
								dimension = EXCLUDED.dimension,
								embedding = EXCLUDED.embedding`,
						params,
					);
				});
			}
		},
		deleteDocument: async (documentId) => {
			await withPgClient(connectionString, async (client) => {
				const table = await client.query("SELECT to_regclass($1) AS name", [
					`public.${PGVECTOR_TABLE}`,
				]);
				if (!(table.rows[0] as { name?: string | null } | undefined)?.name)
					return;
				await client.query(
					`DELETE FROM ${PGVECTOR_TABLE} WHERE document_id = $1`,
					[documentId],
				);
			});
		},
		deleteBases: async (baseIds) => {
			if (baseIds.length === 0) return;
			await withPgClient(connectionString, async (client) => {
				const table = await client.query("SELECT to_regclass($1) AS name", [
					`public.${PGVECTOR_TABLE}`,
				]);
				if (!(table.rows[0] as { name?: string | null } | undefined)?.name)
					return;
				await client.query(
					`DELETE FROM ${PGVECTOR_TABLE} WHERE base_id = ANY($1::text[])`,
					[[...baseIds]],
				);
			});
		},
		search: async (query) => {
			if (query.baseIds.length === 0) return [];
			return withPgClient(connectionString, async (client) => {
				const table = await client.query("SELECT to_regclass($1) AS name", [
					`public.${PGVECTOR_TABLE}`,
				]);
				if (!(table.rows[0] as { name?: string | null } | undefined)?.name)
					return [];
				const result = await client.query<{
					chunk_id: string;
					score: number | string;
				}>(
					`WITH picked AS MATERIALIZED (
						SELECT chunk_id, embedding FROM ${PGVECTOR_TABLE}
						WHERE base_id = ANY($2::text[]) AND dimension = $3
					)
					SELECT chunk_id, 1 - (embedding <=> $1::vector) AS score
					FROM picked
					ORDER BY embedding <=> $1::vector
					LIMIT $4`,
					[
						`[${query.embedding.join(",")}]`,
						[...query.baseIds],
						query.embedding.length,
						query.limit,
					],
				);
				return result.rows.map((row) => ({
					chunkId: row.chunk_id,
					score: Number(row.score),
				}));
			});
		},
		ping: async () => {
			await withPgClient(connectionString, async (client) => {
				try {
					await client.query("SELECT '[1,2,3]'::vector AS sample");
				} catch (error) {
					const message = error instanceof Error ? error.message : "";
					if (/type .*vector.* does not exist|extension/i.test(message)) {
						throw new Error(
							"未检测到 pgvector 扩展，请先执行 CREATE EXTENSION vector",
						);
					}
					throw error;
				}
			});
		},
	};
}

// ───────────────────────── Qdrant ─────────────────────────

function qdrantAdapter(parsed: ParsedVectorStore): VectorStoreAdapter {
	const collection = parsed.collection ?? DEFAULT_VECTOR_COLLECTION;
	const headers = (): Record<string, string> => ({
		"Content-Type": "application/json",
		...(parsed.apiKey ? { "api-key": parsed.apiKey } : {}),
	});
	const collUrl = () =>
		`${parsed.endpoint}/collections/${encodeURIComponent(collection)}`;
	return {
		driver: "qdrant",
		ensure: async (dimension) => {
			const existing = await httpRequest(collUrl(), {
				method: "GET",
				headers: headers(),
			});
			if (existing.status === 200) return;
			if (existing.status !== 404) ensureOk(existing, "Qdrant 查询集合");
			const created = await httpRequest(collUrl(), {
				method: "PUT",
				headers: headers(),
				body: jsonBody({ vectors: { size: dimension, distance: "Cosine" } }),
			});
			if (created.status === 409) return;
			ensureOk(created, "Qdrant 创建集合");
		},
		upsert: async (records) => {
			if (records.length === 0) return;
			const result = await httpRequest(`${collUrl()}/points?wait=true`, {
				method: "PUT",
				headers: headers(),
				body: jsonBody({
					points: records.map((record) => ({
						id: record.chunkId,
						vector: record.embedding,
						payload: {
							base_id: record.baseId,
							document_id: record.documentId,
							workspace_id: record.workspaceId,
						},
					})),
				}),
			});
			ensureOk(result, "Qdrant 写入向量");
		},
		deleteDocument: async (documentId) => {
			const result = await httpRequest(`${collUrl()}/points/delete?wait=true`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({
					filter: {
						must: [{ key: "document_id", match: { value: documentId } }],
					},
				}),
			});
			if (result.status === 404) return;
			ensureOk(result, "Qdrant 删除文档向量");
		},
		deleteBases: async (baseIds) => {
			if (baseIds.length === 0) return;
			const result = await httpRequest(`${collUrl()}/points/delete?wait=true`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({
					filter: {
						must: [{ key: "base_id", match: { any: [...baseIds] } }],
					},
				}),
			});
			if (result.status === 404) return;
			ensureOk(result, "Qdrant 删除知识库向量");
		},
		search: async (query) => {
			const result = await httpRequest(`${collUrl()}/points/search`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({
					vector: query.embedding,
					limit: query.limit,
					with_payload: false,
					filter: {
						must: [{ key: "base_id", match: { any: [...query.baseIds] } }],
					},
				}),
			});
			if (result.status === 404) return [];
			ensureOk(result, "Qdrant 向量检索");
			const body = result.json as {
				result?: Array<{ id?: string | number; score?: number }>;
			};
			return (body.result ?? [])
				.filter(
					(row) =>
						row.id !== undefined &&
						row.id !== null &&
						typeof row.score === "number",
				)
				.map((row) => ({
					chunkId: String(row.id),
					score: Number(row.score),
				}));
		},
		ping: async () => {
			const result = await httpRequest(`${parsed.endpoint}/collections`, {
				method: "GET",
				headers: headers(),
			});
			ensureOk(result, "Qdrant 连接检测");
		},
	};
}

// ───────────────────────── Milvus ─────────────────────────

function milvusEscape(value: string): string {
	return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

function milvusAdapter(parsed: ParsedVectorStore): VectorStoreAdapter {
	const collection = parsed.collection ?? DEFAULT_VECTOR_COLLECTION;
	const headers = (): Record<string, string> => ({
		"Content-Type": "application/json",
		...(parsed.apiKey ? { Authorization: `Bearer ${parsed.apiKey}` } : {}),
	});
	const withDb = (body: Record<string, unknown>) =>
		parsed.database ? { ...body, dbName: parsed.database } : body;
	const post = async (
		path: string,
		body: Record<string, unknown>,
		timeoutMs?: number,
	) => {
		const result = await httpRequest(
			`${parsed.endpoint}${path}`,
			{ method: "POST", headers: headers(), body: jsonBody(withDb(body)) },
			timeoutMs,
		);
		ensureOk(result, "Milvus 请求");
		const payload = result.json as { code?: number; message?: string };
		if (typeof payload.code === "number" && payload.code !== 0) {
			throw new Error(
				`Milvus 返回错误（code ${payload.code}）：${payload.message ?? "未知错误"}`,
			);
		}
		return result;
	};
	return {
		driver: "milvus",
		ensure: async (dimension) => {
			const result = await httpRequest(
				`${parsed.endpoint}/v2/vectordb/collections/create`,
				{
					method: "POST",
					headers: headers(),
					body: jsonBody(
						withDb({
							collectionName: collection,
							dimension,
							metricType: "COSINE",
							idType: "VarChar",
							maxLength: 64,
							enableDynamicField: true,
						}),
					),
				},
			);
			if (result.status >= 200 && result.status < 300) {
				const payload = result.json as { code?: number; message?: string };
				if (typeof payload.code === "number" && payload.code !== 0) {
					if (/already exist/i.test(payload.message ?? "")) return;
					throw new Error(
						`Milvus 创建集合失败（code ${payload.code}）：${payload.message ?? "未知错误"}`,
					);
				}
				return;
			}
			if (result.status === 409 || /already exist/i.test(result.text)) return;
			ensureOk(result, "Milvus 创建集合");
		},
		upsert: async (records) => {
			if (records.length === 0) return;
			await post("/v2/vectordb/entities/upsert", {
				collectionName: collection,
				data: records.map((record) => ({
					id: record.chunkId,
					vector: record.embedding,
					base_id: record.baseId,
					document_id: record.documentId,
					workspace_id: record.workspaceId ?? "",
				})),
			});
		},
		deleteDocument: async (documentId) => {
			await post("/v2/vectordb/entities/delete", {
				collectionName: collection,
				filter: `document_id == "${milvusEscape(documentId)}"`,
			});
		},
		deleteBases: async (baseIds) => {
			if (baseIds.length === 0) return;
			const list = baseIds.map((id) => `"${milvusEscape(id)}"`).join(", ");
			await post("/v2/vectordb/entities/delete", {
				collectionName: collection,
				filter: `base_id in [${list}]`,
			});
		},
		search: async (query) => {
			const list = query.baseIds
				.map((id) => `"${milvusEscape(id)}"`)
				.join(", ");
			const result = await post("/v2/vectordb/entities/search", {
				collectionName: collection,
				data: [query.embedding],
				limit: query.limit,
				filter: `base_id in [${list}]`,
			});
			const payload = result.json as {
				data?: Array<{
					id?: string | number;
					distance?: number;
					score?: number;
				}>;
			};
			return (payload.data ?? [])
				.map((row) => ({
					chunkId: String(row.id ?? ""),
					score:
						typeof row.distance === "number"
							? row.distance
							: typeof row.score === "number"
								? row.score
								: 0,
				}))
				.filter((row) => row.chunkId !== "");
		},
		ping: async () => {
			await post("/v2/vectordb/collections/list", {});
		},
	};
}

// ───────────────────────── Weaviate ─────────────────────────

const WEAVIATE_CLASS = "DamRagChunk";

function weaviateAdapter(parsed: ParsedVectorStore): VectorStoreAdapter {
	const headers = (): Record<string, string> => {
		const value: Record<string, string> = {
			"Content-Type": "application/json",
		};
		if (parsed.apiKey) {
			value.Authorization = `Bearer ${parsed.apiKey}`;
		} else if (parsed.username) {
			value.Authorization = `Basic ${Buffer.from(`${parsed.username}:${parsed.password ?? ""}`).toString("base64")}`;
		}
		return value;
	};
	const whereFor = (field: string, values: readonly string[]) => {
		const operands = values.map((value) => ({
			path: [field],
			operator: "Equal",
			valueText: value,
		}));
		return operands.length === 1 ? operands[0] : { operator: "Or", operands };
	};
	const whereGraphql = (field: string, values: readonly string[]) => {
		const operands = values.map(
			(value) =>
				`{path:["${field}"], operator:Equal, valueText:${JSON.stringify(value)}}`,
		);
		return operands.length === 1
			? operands[0]
			: `{operator:Or, operands:[${operands.join(", ")}]}`;
	};
	return {
		driver: "weaviate",
		ensure: async () => {
			const existing = await httpRequest(
				`${parsed.endpoint}/v1/schema/${WEAVIATE_CLASS}`,
				{ method: "GET", headers: headers() },
			);
			if (existing.status === 200) return;
			if (existing.status !== 404) ensureOk(existing, "Weaviate 查询集合");
			const created = await httpRequest(`${parsed.endpoint}/v1/schema`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({
					class: WEAVIATE_CLASS,
					vectorizer: "none",
					vectorIndexConfig: { distance: "cosine" },
					properties: [
						{ name: "chunkId", dataType: ["text"] },
						{ name: "baseId", dataType: ["text"] },
						{ name: "documentId", dataType: ["text"] },
						{ name: "workspaceId", dataType: ["text"] },
					],
				}),
			});
			if (created.status === 422 && /already exists/i.test(created.text))
				return;
			ensureOk(created, "Weaviate 创建集合");
		},
		upsert: async (records) => {
			if (records.length === 0) return;
			const result = await httpRequest(`${parsed.endpoint}/v1/batch/objects`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({
					objects: records.map((record) => ({
						id: record.chunkId,
						class: WEAVIATE_CLASS,
						vector: record.embedding,
						properties: {
							chunkId: record.chunkId,
							baseId: record.baseId,
							documentId: record.documentId,
							workspaceId: record.workspaceId ?? "",
						},
					})),
				}),
			});
			ensureOk(result, "Weaviate 写入向量");
			if (Array.isArray(result.json)) {
				const failed = result.json.find(
					(item) =>
						typeof item === "object" &&
						item !== null &&
						"result" in item &&
						typeof (item as { result?: { errors?: unknown } }).result ===
							"object" &&
						(item as { result?: { errors?: unknown } }).result?.errors,
				);
				if (failed) throw new Error("Weaviate 批量写入存在失败对象");
			}
		},
		deleteDocument: async (documentId) => {
			const result = await httpRequest(`${parsed.endpoint}/v1/batch/objects`, {
				method: "DELETE",
				headers: headers(),
				body: jsonBody({
					match: {
						class: WEAVIATE_CLASS,
						where: whereFor("documentId", [documentId]),
					},
				}),
			});
			if (result.status === 404) return;
			ensureOk(result, "Weaviate 删除文档向量");
		},
		deleteBases: async (baseIds) => {
			if (baseIds.length === 0) return;
			const result = await httpRequest(`${parsed.endpoint}/v1/batch/objects`, {
				method: "DELETE",
				headers: headers(),
				body: jsonBody({
					match: {
						class: WEAVIATE_CLASS,
						where: whereFor("baseId", baseIds),
					},
				}),
			});
			if (result.status === 404) return;
			ensureOk(result, "Weaviate 删除知识库向量");
		},
		search: async (query) => {
			const graphql = `{ Get { ${WEAVIATE_CLASS}(limit: ${Math.max(1, Math.round(query.limit))}, nearVector: {vector: ${JSON.stringify(query.embedding)}}, where: ${whereGraphql("baseId", query.baseIds)}) { _additional { id distance } } } }`;
			const result = await httpRequest(`${parsed.endpoint}/v1/graphql`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({ query: graphql }),
			});
			if (result.status === 404) return [];
			ensureOk(result, "Weaviate 向量检索");
			const payload = result.json as {
				data?: {
					Get?: Record<
						string,
						Array<{ _additional?: { id?: string; distance?: number } }>
					>;
				};
			};
			const rows = payload.data?.Get?.[WEAVIATE_CLASS] ?? [];
			return rows
				.map((row) => ({
					chunkId: row._additional?.id ?? "",
					score: 1 - (row._additional?.distance ?? 2),
				}))
				.filter((row) => row.chunkId !== "");
		},
		ping: async () => {
			const result = await httpRequest(
				`${parsed.endpoint}/v1/.well-known/ready`,
				{ method: "GET", headers: headers() },
			);
			ensureOk(result, "Weaviate 连接检测");
		},
	};
}

// ───────────────────────── Pinecone ─────────────────────────

function pineconeAdapter(parsed: ParsedVectorStore): VectorStoreAdapter {
	const headers = (): Record<string, string> => ({
		"Content-Type": "application/json",
		...(parsed.apiKey ? { "Api-Key": parsed.apiKey } : {}),
	});
	return {
		driver: "pinecone",
		ensure: async () => {
			// 索引由用户在 Pinecone 控制台创建，维度需与 embedding 模型一致
		},
		upsert: async (records) => {
			if (records.length === 0) return;
			const result = await httpRequest(`${parsed.endpoint}/vectors/upsert`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({
					vectors: records.map((record) => ({
						id: record.chunkId,
						values: record.embedding,
						metadata: {
							base_id: record.baseId,
							document_id: record.documentId,
							workspace_id: record.workspaceId,
						},
					})),
				}),
			});
			ensureOk(result, "Pinecone 写入向量");
		},
		deleteDocument: async (documentId) => {
			const result = await httpRequest(`${parsed.endpoint}/vectors/delete`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({
					filter: { document_id: { $eq: documentId } },
				}),
			});
			ensureOk(result, "Pinecone 删除文档向量");
		},
		deleteBases: async (baseIds) => {
			if (baseIds.length === 0) return;
			const result = await httpRequest(`${parsed.endpoint}/vectors/delete`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({
					filter: { base_id: { $in: [...baseIds] } },
				}),
			});
			ensureOk(result, "Pinecone 删除知识库向量");
		},
		search: async (query) => {
			const filter =
				query.baseIds.length === 1
					? { base_id: { $eq: query.baseIds[0] } }
					: { base_id: { $in: [...query.baseIds] } };
			const result = await httpRequest(`${parsed.endpoint}/query`, {
				method: "POST",
				headers: headers(),
				body: jsonBody({
					vector: query.embedding,
					topK: query.limit,
					includeValues: false,
					includeMetadata: false,
					filter,
				}),
			});
			ensureOk(result, "Pinecone 向量检索");
			const payload = result.json as {
				matches?: Array<{ id?: string; score?: number }>;
			};
			return (payload.matches ?? [])
				.filter((row) => typeof row.id === "string")
				.map((row) => ({
					chunkId: String(row.id),
					score: typeof row.score === "number" ? row.score : 0,
				}));
		},
		ping: async () => {
			const result = await httpRequest(
				`${parsed.endpoint}/describe_index_stats`,
				{ method: "POST", headers: headers(), body: jsonBody({}) },
			);
			ensureOk(result, "Pinecone 连接检测");
		},
	};
}

export function createVectorStoreAdapter(
	parsed: ParsedVectorStore,
): VectorStoreAdapter | null {
	if (parsed.driver === "http") return null;
	if (parsed.driver === "pgvector") return pgvectorAdapter(parsed.endpoint);
	if (parsed.driver === "qdrant") return qdrantAdapter(parsed);
	if (parsed.driver === "milvus") return milvusAdapter(parsed);
	if (parsed.driver === "weaviate") return weaviateAdapter(parsed);
	return pineconeAdapter(parsed);
}

export function createVectorStoreAdapterFromUrl(
	rawUrl: string | null | undefined,
): VectorStoreAdapter | null {
	if (!rawUrl?.trim()) return null;
	const parsed = parseStorageUrl("vector", rawUrl);
	if (parsed.kind !== "vector") return null;
	return createVectorStoreAdapter(parsed);
}

export function vectorStoreDriverLabel(driver: string): string {
	const labels: Record<string, string> = {
		pgvector: "PostgreSQL + pgvector",
		qdrant: "Qdrant",
		milvus: "Milvus",
		weaviate: "Weaviate",
		pinecone: "Pinecone",
		http: "HTTP",
	};
	return labels[driver] ?? driver;
}
