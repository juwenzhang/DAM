import { withPgClient } from "./pg.server";

/**
 * 自定义 data-store（PostgreSQL）：保存工作区文档的分块正文与元数据。
 * 控制面数据（工作区、配置、文档元数据、会话、埋点、评测）仍在平台 Postgres。
 */

const TABLE = "dam_rag_chunks";
const INSERT_BATCH_SIZE = 60;

export interface DataStoreChunkInput {
	chunkId: string;
	baseId: string;
	documentId: string;
	chunkIndex: number;
	content: string;
	headingPath: string;
	page: number | null;
	embedding: number[] | null;
	title: string;
	sourceType: string;
	sourceUrl: string | null;
}

export interface DataStoreChunkCandidate {
	chunkId: string;
	documentId: string;
	content: string;
	headingPath: string;
	page: number | null;
	title: string;
	sourceType: string;
	sourceUrl: string | null;
}

export interface DataStoreKeywordHit {
	chunkId: string;
	score: number;
}

export interface DataStoreVectorRow {
	chunkId: string;
	embedding: number[];
}

const SCHEMA_STATEMENTS = [
	`CREATE TABLE IF NOT EXISTS ${TABLE} (
		id text PRIMARY KEY,
		base_id text NOT NULL,
		document_id text NOT NULL,
		chunk_index integer NOT NULL DEFAULT 0,
		content text NOT NULL,
		heading_path text NOT NULL DEFAULT '',
		page integer,
		title text NOT NULL DEFAULT '',
		source_type text NOT NULL DEFAULT '',
		source_url text,
		embedding jsonb
	)`,
	`CREATE INDEX IF NOT EXISTS ${TABLE}_base_idx ON ${TABLE} (base_id)`,
	`CREATE INDEX IF NOT EXISTS ${TABLE}_doc_idx ON ${TABLE} (document_id)`,
];

async function ensureSchema(client: import("pg").Client): Promise<void> {
	for (const statement of SCHEMA_STATEMENTS) {
		await client.query(statement);
	}
}

function normalizeEmbedding(value: unknown): number[] {
	if (Array.isArray(value)) {
		return value
			.map((item) => Number(item))
			.filter((item) => Number.isFinite(item));
	}
	if (typeof value === "string") {
		try {
			const parsed = JSON.parse(value) as unknown;
			return normalizeEmbedding(parsed);
		} catch {
			return [];
		}
	}
	return [];
}

/** 用新分块替换某个文档在 data-store 中的全部内容（含建表） */
export async function replaceDataStoreDocumentChunks(
	connectionString: string,
	input: {
		baseId: string;
		documentId: string;
		chunks: readonly DataStoreChunkInput[];
	},
): Promise<void> {
	await withPgClient(
		connectionString,
		async (client) => {
			await ensureSchema(client);
			await client.query("BEGIN");
			try {
				await client.query(`DELETE FROM ${TABLE} WHERE document_id = $1`, [
					input.documentId,
				]);
				for (
					let offset = 0;
					offset < input.chunks.length;
					offset += INSERT_BATCH_SIZE
				) {
					const batch = input.chunks.slice(offset, offset + INSERT_BATCH_SIZE);
					const params: unknown[] = [];
					const rows: string[] = [];
					for (const chunk of batch) {
						const values: unknown[] = [
							chunk.chunkId,
							input.baseId,
							input.documentId,
							chunk.chunkIndex,
							chunk.content,
							chunk.headingPath,
							chunk.page,
							chunk.title,
							chunk.sourceType,
							chunk.sourceUrl,
							chunk.embedding && chunk.embedding.length > 0
								? JSON.stringify(chunk.embedding)
								: null,
						];
						const start = params.length;
						for (const value of values) params.push(value);
						const placeholders = values.map((_, index) =>
							index === values.length - 1
								? `$${start + index + 1}::jsonb`
								: `$${start + index + 1}`,
						);
						rows.push(`(${placeholders.join(", ")})`);
					}
					await client.query(
						`INSERT INTO ${TABLE}
							(id, base_id, document_id, chunk_index, content, heading_path, page, title, source_type, source_url, embedding)
							VALUES ${rows.join(", ")}`,
						params,
					);
				}
				await client.query("COMMIT");
			} catch (error) {
				await client.query("ROLLBACK").catch(() => undefined);
				throw error;
			}
		},
		{ queryTimeoutMs: 30_000 },
	);
}

export async function deleteDataStoreDocumentChunks(
	connectionString: string,
	documentId: string,
): Promise<void> {
	await withPgClient(connectionString, async (client) => {
		const exists = await client.query("SELECT to_regclass($1) AS name", [
			`public.${TABLE}`,
		]);
		if (!(exists.rows[0] as { name?: string | null } | undefined)?.name) return;
		await client.query(`DELETE FROM ${TABLE} WHERE document_id = $1`, [
			documentId,
		]);
	});
}

export async function deleteDataStoreBaseChunks(
	connectionString: string,
	baseIds: readonly string[],
): Promise<void> {
	if (baseIds.length === 0) return;
	await withPgClient(connectionString, async (client) => {
		const exists = await client.query("SELECT to_regclass($1) AS name", [
			`public.${TABLE}`,
		]);
		if (!(exists.rows[0] as { name?: string | null } | undefined)?.name) return;
		await client.query(`DELETE FROM ${TABLE} WHERE base_id = ANY($1::text[])`, [
			[...baseIds],
		]);
	});
}

function escapeLikePattern(value: string): string {
	return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

function isCjkTerm(term: string): boolean {
	const code = term.codePointAt(0) ?? 0;
	return (
		(code >= 0x3400 && code <= 0x9fff) || (code >= 0xf900 && code <= 0xfaff)
	);
}

/** 与平台知识库一致的关键词召回：数据库内 LIKE 过滤 + 打分 */
export async function rankKeywordChunksInDataStore(
	connectionString: string,
	input: {
		baseIds: readonly string[];
		query: string;
		terms: readonly string[];
		limit?: number;
	},
): Promise<DataStoreKeywordHit[]> {
	if (input.baseIds.length === 0) return [];
	const normalizedQuery = input.query.trim().toLowerCase();
	const terms = input.terms.slice(0, 32);
	if (!normalizedQuery && terms.length === 0) return [];
	const params: unknown[] = [];
	const add = (value: unknown): string => {
		params.push(value);
		return `$${params.length}`;
	};
	const baseParam = add([...input.baseIds]);
	const matchConditions: string[] = [];
	const scoreParts: string[] = [];
	if (normalizedQuery.length >= 2) {
		const patternParam = add(`%${escapeLikePattern(normalizedQuery)}%`);
		matchConditions.push(`text LIKE ${patternParam}`);
		scoreParts.push(`(CASE WHEN text LIKE ${patternParam} THEN 6 ELSE 0 END)`);
	}
	for (const term of terms) {
		const patternParam = add(`%${escapeLikePattern(term)}%`);
		matchConditions.push(`text LIKE ${patternParam}`);
		const weight = isCjkTerm(term) ? 1 : Math.min(4, term.length / 2);
		const termParam = add(term);
		const weightParam = add(weight);
		scoreParts.push(
			`LEAST((LENGTH(text) - LENGTH(REPLACE(text, ${termParam}, ''))) / LENGTH(${termParam}), 5) * CAST(${weightParam} AS double precision)`,
		);
	}
	if (matchConditions.length === 0 || scoreParts.length === 0) return [];
	const limitParam = add(input.limit ?? 60);
	const sql = `
		WITH candidates AS (
			SELECT id, LOWER(CONCAT_WS(E'\\n', title, heading_path, content)) AS text
			FROM ${TABLE}
			WHERE base_id = ANY(${baseParam}::text[])
		)
		SELECT id, CAST((${scoreParts.join(" + ")}) AS double precision) AS score
		FROM candidates
		WHERE ${matchConditions.join(" OR ")}
		ORDER BY score DESC
		LIMIT ${limitParam}
	`;
	return withPgClient(connectionString, async (client) => {
		const result = await client.query<{ id: string; score: number | string }>(
			sql,
			params,
		);
		return result.rows.map((row) => ({
			chunkId: row.id,
			score: Number(row.score),
		}));
	});
}

/** 读取分块向量（未配置外部 vector-store 时在应用侧做余弦相似度） */
export async function findDataStoreVectorRows(
	connectionString: string,
	baseIds: readonly string[],
): Promise<DataStoreVectorRow[]> {
	if (baseIds.length === 0) return [];
	return withPgClient(connectionString, async (client) => {
		const exists = await client.query("SELECT to_regclass($1) AS name", [
			`public.${TABLE}`,
		]);
		if (!(exists.rows[0] as { name?: string | null } | undefined)?.name)
			return [];
		const result = await client.query<{ id: string; embedding: unknown }>(
			`SELECT id, embedding FROM ${TABLE} WHERE base_id = ANY($1::text[]) AND embedding IS NOT NULL LIMIT 4000`,
			[[...baseIds]],
		);
		const rows: DataStoreVectorRow[] = [];
		for (const row of result.rows) {
			const embedding = normalizeEmbedding(row.embedding);
			if (embedding.length === 0) continue;
			rows.push({ chunkId: row.id, embedding });
		}
		return rows;
	});
}

export async function getDataStoreCandidatesByIds(
	connectionString: string,
	ids: readonly string[],
): Promise<DataStoreChunkCandidate[]> {
	if (ids.length === 0) return [];
	return withPgClient(connectionString, async (client) => {
		const exists = await client.query("SELECT to_regclass($1) AS name", [
			`public.${TABLE}`,
		]);
		if (!(exists.rows[0] as { name?: string | null } | undefined)?.name)
			return [];
		const result = await client.query<{
			id: string;
			document_id: string;
			content: string;
			heading_path: string;
			page: number | null;
			title: string;
			source_type: string;
			source_url: string | null;
		}>(
			`SELECT id, document_id, content, heading_path, page, title, source_type, source_url
			FROM ${TABLE} WHERE id = ANY($1::text[])`,
			[[...ids]],
		);
		return result.rows.map((row) => ({
			chunkId: row.id,
			documentId: row.document_id,
			content: row.content,
			headingPath: row.heading_path,
			page: row.page,
			title: row.title,
			sourceType: row.source_type,
			sourceUrl: row.source_url,
		}));
	});
}

export async function getDataStoreChunkCountsByBase(
	connectionString: string,
	baseIds: readonly string[],
): Promise<Map<string, number>> {
	const map = new Map<string, number>();
	if (baseIds.length === 0) return map;
	return withPgClient(connectionString, async (client) => {
		const exists = await client.query("SELECT to_regclass($1) AS name", [
			`public.${TABLE}`,
		]);
		if (!(exists.rows[0] as { name?: string | null } | undefined)?.name)
			return map;
		const result = await client.query<{
			base_id: string;
			count: string | number;
		}>(
			`SELECT base_id, count(*) AS count FROM ${TABLE} WHERE base_id = ANY($1::text[]) GROUP BY base_id`,
			[[...baseIds]],
		);
		for (const row of result.rows) {
			map.set(row.base_id, Number(row.count));
		}
		return map;
	});
}

export async function pingDataStore(connectionString: string): Promise<void> {
	await withPgClient(connectionString, async (client) => {
		await client.query("SELECT 1");
	});
}
