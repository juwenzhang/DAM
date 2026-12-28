import type {
	RemoteMcpConnection,
	RemoteToolResponse,
} from "@dam/contracts/mcp/remote";
import {
	operationErrorResult,
	textResult,
} from "@dam/server-kit/mcp/result.server";
import {
	assertHostAllowed,
	basicAuthHeader,
	bearerAuthHeader,
	clampInt,
	type HttpEndpoint,
	normalizeConnectionUrl,
	optionalTrimmedString,
	parseOptionalObject,
	requireTrimmedString,
	resolveHttpEndpoint,
} from "@dam/server-kit/security/remote-network";
import { VECTOR_TYPES, type VectorType } from "./tools";

const DEFAULT_PORTS: Record<VectorType, number> = {
	qdrant: 6333,
	milvus: 19530,
	weaviate: 8080,
	chromadb: 8000,
	neo4j: 7474,
};

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function vectorHeaders(
	type: VectorType,
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
): Record<string, string> {
	const headers: Record<string, string> = { Accept: "application/json" };
	if (type === "qdrant") {
		const token = conn.apiKey?.trim();
		if (token) headers["api-key"] = token;
		else if (endpoint.user || endpoint.password) {
			headers.Authorization = basicAuthHeader(endpoint.user, endpoint.password);
		}
		return headers;
	}
	if (type === "neo4j") {
		if (endpoint.user || endpoint.password) {
			headers.Authorization = basicAuthHeader(endpoint.user, endpoint.password);
		}
		return headers;
	}
	if (conn.apiKey?.trim()) {
		headers.Authorization = bearerAuthHeader(conn.apiKey.trim());
	} else if (endpoint.user || endpoint.password) {
		headers.Authorization = basicAuthHeader(endpoint.user, endpoint.password);
	}
	return headers;
}

interface RequestOptions {
	method?: string;
	body?: unknown;
	headers?: Record<string, string>;
}

async function requestJson(
	endpoint: HttpEndpoint,
	path: string,
	options: RequestOptions = {},
): Promise<unknown> {
	const headers: Record<string, string> = { ...options.headers };
	let body: string | undefined;
	if (options.body !== undefined) {
		headers["Content-Type"] = "application/json";
		body = JSON.stringify(options.body);
	}
	const response = await fetch(`${endpoint.base}${path}`, {
		method: options.method ?? (body !== undefined ? "POST" : "GET"),
		headers,
		body,
		signal: AbortSignal.timeout(8000),
	});
	const text = await response.text();
	if (!response.ok) {
		throw new Error(`HTTP ${response.status}: ${text.slice(0, 300)}`);
	}
	if (!text) return {};
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

async function validateVectorConnection(
	conn: RemoteMcpConnection,
	type: VectorType,
): Promise<void> {
	if (conn.url?.trim()) {
		let parsed: URL;
		try {
			parsed = new URL(conn.url.trim());
		} catch {
			throw new Error("连接 URL 格式错误");
		}
		if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
			throw new Error("向量 / 图数据库 MCP 仅支持 HTTP(S) 管理接口地址");
		}
		await assertHostAllowed(parsed.hostname);
	} else {
		await assertHostAllowed(conn.host ?? "");
	}
	if (
		conn.port !== undefined &&
		(!Number.isInteger(conn.port) || conn.port < 1 || conn.port > 65535)
	) {
		throw new Error("端口不合法");
	}
	if (!VECTOR_TYPES.includes(type)) {
		throw new Error(`不支持的向量 / 图数据库类型`);
	}
}

function unwrapQdrant(data: unknown): unknown {
	if (isRecord(data) && "result" in data) return data.result;
	return data;
}

function requireVectorArg(value: unknown, label = "vector"): number[] {
	if (
		!Array.isArray(value) ||
		value.length === 0 ||
		!value.every((item) => typeof item === "number" && Number.isFinite(item))
	) {
		throw new Error(`${label} 必须是非空数字数组`);
	}
	return value as number[];
}

function stringArray(value: unknown): string[] | undefined {
	if (!Array.isArray(value)) return undefined;
	const items = value.filter(
		(item): item is string => typeof item === "string" && item.trim() !== "",
	);
	return items.length > 0 ? items : undefined;
}

/* ── Qdrant ── */

async function runQdrantTool(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	const headers = vectorHeaders("qdrant", conn, endpoint);
	switch (tool) {
		case "list_collections": {
			const data = unwrapQdrant(
				await requestJson(endpoint, "/collections", { headers }),
			);
			if (isRecord(data) && Array.isArray(data.collections)) {
				return { collections: data.collections.slice(0, 200) };
			}
			return { collections: [] };
		}
		case "collection_info": {
			const collection = requireTrimmedString(args.collection, "collection");
			return {
				collection,
				info: unwrapQdrant(
					await requestJson(
						endpoint,
						`/collections/${encodeURIComponent(collection)}`,
						{ headers },
					),
				),
			};
		}
		case "scroll_points": {
			const collection = requireTrimmedString(args.collection, "collection");
			const body: Record<string, unknown> = {
				limit: clampInt(args.limit, 50, 1, 200),
				with_payload: args.withPayload !== false,
				with_vector: args.withVector === true,
			};
			if (
				typeof args.offset === "string" ||
				(typeof args.offset === "number" && Number.isFinite(args.offset))
			) {
				body.offset = args.offset;
			}
			const filter = parseOptionalObject(args.filter, "filter");
			if (filter) body.filter = filter;
			return unwrapQdrant(
				await requestJson(
					endpoint,
					`/collections/${encodeURIComponent(collection)}/points/scroll`,
					{ headers, body },
				),
			);
		}
		case "count_points": {
			const collection = requireTrimmedString(args.collection, "collection");
			const body: Record<string, unknown> = {
				exact: args.exact !== false,
			};
			const filter = parseOptionalObject(args.filter, "filter");
			if (filter) body.filter = filter;
			return unwrapQdrant(
				await requestJson(
					endpoint,
					`/collections/${encodeURIComponent(collection)}/points/count`,
					{ headers, body },
				),
			);
		}
		case "search_points": {
			const collection = requireTrimmedString(args.collection, "collection");
			const vector = requireVectorArg(args.vector);
			const body: Record<string, unknown> = {
				vector,
				limit: clampInt(args.limit, 10, 1, 50),
				with_payload: args.withPayload !== false,
				with_vector: false,
			};
			const filter = parseOptionalObject(args.filter, "filter");
			if (filter) body.filter = filter;
			return unwrapQdrant(
				await requestJson(
					endpoint,
					`/collections/${encodeURIComponent(collection)}/points/search`,
					{ headers, body },
				),
			);
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── Milvus RESTful v2 ── */

async function milvusPost(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	path: string,
	body: Record<string, unknown>,
): Promise<unknown> {
	const data = await requestJson(endpoint, path, {
		method: "POST",
		headers: vectorHeaders("milvus", conn, endpoint),
		body,
	});
	if (isRecord(data) && "code" in data) {
		const code = data.code;
		if (typeof code === "number" && code !== 0) {
			throw new Error(
				`Milvus: ${typeof data.message === "string" ? data.message : `code ${code}`}`,
			);
		}
		if ("data" in data) return data.data;
	}
	return data;
}

async function runMilvusTool(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	const dbName = optionalTrimmedString(args.dbName) ?? conn.database?.trim();
	const withDb = dbName ? { dbName } : {};
	switch (tool) {
		case "list_databases": {
			return {
				databases: await milvusPost(
					conn,
					endpoint,
					"/v2/vectordb/databases/list",
					{},
				),
			};
		}
		case "list_collections": {
			return {
				...(dbName ? { database: dbName } : {}),
				collections: await milvusPost(
					conn,
					endpoint,
					"/v2/vectordb/collections/list",
					withDb,
				),
			};
		}
		case "describe_collection": {
			const collectionName = requireTrimmedString(
				args.collection,
				"collection",
			);
			return {
				collection: collectionName,
				info: await milvusPost(
					conn,
					endpoint,
					"/v2/vectordb/collections/describe",
					{ collectionName, ...withDb },
				),
			};
		}
		case "query": {
			const collectionName = requireTrimmedString(
				args.collection,
				"collection",
			);
			const filter =
				optionalTrimmedString(args.filter) ?? optionalTrimmedString(args.expr);
			const ids = Array.isArray(args.ids) ? args.ids : undefined;
			if (!filter && !ids) {
				throw new Error("缺少参数 filter（或 ids）");
			}
			const body: Record<string, unknown> = {
				collectionName,
				limit: clampInt(args.limit, 50, 1, 200),
				...withDb,
			};
			if (filter) body.filter = filter;
			if (ids) body.ids = ids;
			if (args.offset !== undefined) {
				body.offset = clampInt(args.offset, 0, 0, 100_000);
			}
			const outputFields = stringArray(args.outputFields);
			if (outputFields) body.outputFields = outputFields;
			return {
				collection: collectionName,
				entities: await milvusPost(
					conn,
					endpoint,
					"/v2/vectordb/entities/query",
					body,
				),
			};
		}
		case "search": {
			const collectionName = requireTrimmedString(
				args.collection,
				"collection",
			);
			const vector = requireVectorArg(args.vector);
			const body: Record<string, unknown> = {
				collectionName,
				data: [vector],
				limit: clampInt(args.limit, 10, 1, 50),
				...withDb,
			};
			const annsField = optionalTrimmedString(args.annsField);
			if (annsField) body.annsField = annsField;
			const filter = optionalTrimmedString(args.filter);
			if (filter) body.filter = filter;
			const outputFields = stringArray(args.outputFields);
			if (outputFields) body.outputFields = outputFields;
			return {
				collection: collectionName,
				results: await milvusPost(
					conn,
					endpoint,
					"/v2/vectordb/entities/search",
					body,
				),
			};
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── Weaviate ── */

async function runWeaviateTool(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	const headers = vectorHeaders("weaviate", conn, endpoint);
	switch (tool) {
		case "meta": {
			const data = await requestJson(endpoint, "/v1/meta", { headers });
			if (!isRecord(data)) return data;
			return {
				version: data.version,
				hostname: data.hostname,
				modules: data.modules,
			};
		}
		case "schema": {
			const data = await requestJson(endpoint, "/v1/schema", { headers });
			const classes =
				isRecord(data) && Array.isArray(data.classes) ? data.classes : [];
			return {
				classes: classes.slice(0, 200).map((item) => {
					if (!isRecord(item)) return item;
					const properties = Array.isArray(item.properties)
						? item.properties.map((property) =>
								isRecord(property)
									? {
											name: property.name,
											dataType: property.dataType,
											description: property.description,
										}
									: property,
							)
						: [];
					return {
						class: item.class,
						description: item.description,
						vectorizer: item.vectorizer,
						properties,
					};
				}),
			};
		}
		case "list_objects": {
			const className =
				optionalTrimmedString(args.className) ??
				optionalTrimmedString(args.class);
			if (!className) throw new Error("缺少参数 className");
			const limit = clampInt(args.limit, 50, 1, 200);
			const params = new URLSearchParams({
				class: className,
				limit: String(limit),
			});
			if (args.includeVector === true) params.set("include", "vector");
			const after = optionalTrimmedString(args.after);
			if (after) params.set("after", after);
			const data = await requestJson(
				endpoint,
				`/v1/objects?${params.toString()}`,
				{ headers },
			);
			const objects =
				isRecord(data) && Array.isArray(data.objects) ? data.objects : [];
			return {
				className,
				objects: objects.map((item) => {
					if (!isRecord(item)) return item;
					return {
						id: item.id,
						class: item.class,
						properties: item.properties,
						vector: item.vector,
						createdAt: item.creationTimeUnix,
						updatedAt: item.lastUpdateTimeUnix,
					};
				}),
			};
		}
		case "get_object": {
			const className =
				optionalTrimmedString(args.className) ??
				optionalTrimmedString(args.class);
			if (!className) throw new Error("缺少参数 className");
			const id = requireTrimmedString(args.id, "id");
			const data = await requestJson(
				endpoint,
				`/v1/objects/${encodeURIComponent(className)}/${encodeURIComponent(id)}`,
				{ headers },
			);
			if (!isRecord(data)) return data;
			return {
				id: data.id,
				class: data.class,
				properties: data.properties,
				vector: data.vector,
				createdAt: data.creationTimeUnix,
				updatedAt: data.lastUpdateTimeUnix,
			};
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── ChromaDB ── */

function chromaDatabase(conn: RemoteMcpConnection): string {
	return encodeURIComponent(conn.database?.trim() || "default_database");
}

async function chromaRequest(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	suffix: string,
	init: RequestOptions = {},
): Promise<unknown> {
	const headers = {
		...vectorHeaders("chromadb", conn, endpoint),
		...init.headers,
	};
	const v2Path = `/api/v2/tenants/default_tenant/databases/${chromaDatabase(conn)}/collections${suffix}`;
	try {
		return await requestJson(endpoint, v2Path, { ...init, headers });
	} catch (error) {
		if (error instanceof Error && error.message.includes("HTTP 404")) {
			return requestJson(endpoint, `/api/v1/collections${suffix}`, {
				...init,
				headers,
			});
		}
		throw error;
	}
}

async function listChromaCollections(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
): Promise<Array<Record<string, unknown>>> {
	const data = await chromaRequest(conn, endpoint, "");
	const list = Array.isArray(data)
		? data
		: isRecord(data) && Array.isArray(data.collections)
			? data.collections
			: [];
	return list.filter(isRecord);
}

async function resolveChromaCollection(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	args: Record<string, unknown>,
): Promise<{ id: string; name: string; raw: Record<string, unknown> }> {
	const requested = requireTrimmedString(args.collection, "collection");
	const list = await listChromaCollections(conn, endpoint);
	const found = list.find(
		(item) => item.id === requested || item.name === requested,
	);
	if (!found) throw new Error(`collection ${requested} 不存在`);
	const id = optionalTrimmedString(found.id) ?? requested;
	const name = optionalTrimmedString(found.name) ?? requested;
	return { id, name, raw: found };
}

async function runChromaTool(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "list_collections": {
			const collections = await listChromaCollections(conn, endpoint);
			return {
				collections: collections.slice(0, 200).map((item) => ({
					id: item.id,
					name: item.name,
					metadata: item.metadata,
					dimension: item.dimension,
				})),
			};
		}
		case "collection_info": {
			const resolved = await resolveChromaCollection(conn, endpoint, args);
			return { collection: resolved.name, info: resolved.raw };
		}
		case "count_collection": {
			const resolved = await resolveChromaCollection(conn, endpoint, args);
			const count = await chromaRequest(
				conn,
				endpoint,
				`/${encodeURIComponent(resolved.id)}/count`,
			);
			return { collection: resolved.name, count };
		}
		case "get_documents": {
			const resolved = await resolveChromaCollection(conn, endpoint, args);
			const body: Record<string, unknown> = {
				limit: clampInt(args.limit, 50, 1, 200),
				include: ["documents", "metadatas"],
			};
			if (args.offset !== undefined) {
				body.offset = clampInt(args.offset, 0, 0, 100_000);
			}
			const where = parseOptionalObject(args.where, "where");
			if (where) body.where = where;
			return {
				collection: resolved.name,
				result: await chromaRequest(
					conn,
					endpoint,
					`/${encodeURIComponent(resolved.id)}/get`,
					{ method: "POST", body },
				),
			};
		}
		case "query_collection": {
			const resolved = await resolveChromaCollection(conn, endpoint, args);
			const vector = requireVectorArg(args.vector);
			const body: Record<string, unknown> = {
				query_embeddings: [vector],
				n_results: clampInt(args.limit, 10, 1, 50),
				include: ["documents", "metadatas", "distances"],
			};
			const where = parseOptionalObject(args.where, "where");
			if (where) body.where = where;
			return {
				collection: resolved.name,
				result: await chromaRequest(
					conn,
					endpoint,
					`/${encodeURIComponent(resolved.id)}/query`,
					{ method: "POST", body },
				),
			};
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── Neo4j HTTP API ── */

interface Neo4jResult {
	columns: string[];
	rows: unknown[][];
	truncated: boolean;
}

async function neo4jQuery(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	statement: string,
	parameters: Record<string, unknown> = {},
): Promise<Neo4jResult> {
	const database = encodeURIComponent(conn.database?.trim() || "neo4j");
	const data = await requestJson(endpoint, `/db/${database}/tx/commit`, {
		method: "POST",
		headers: vectorHeaders("neo4j", conn, endpoint),
		body: {
			statements: [
				{
					statement,
					parameters,
					resultDataContents: ["row"],
				},
			],
		},
	});
	if (!isRecord(data)) return { columns: [], rows: [], truncated: false };
	const errors = Array.isArray(data.errors) ? data.errors : [];
	if (errors.length > 0) {
		const message = errors
			.map((error) =>
				isRecord(error) && typeof error.message === "string"
					? error.message
					: JSON.stringify(error),
			)
			.join("; ");
		throw new Error(`Neo4j: ${message.slice(0, 400)}`);
	}
	const results = Array.isArray(data.results) ? data.results : [];
	const first = results[0];
	if (!isRecord(first)) return { columns: [], rows: [], truncated: false };
	const columns = Array.isArray(first.columns)
		? first.columns.filter((item): item is string => typeof item === "string")
		: [];
	const rawRows = Array.isArray(first.data) ? first.data : [];
	const allRows = rawRows
		.map((item) =>
			isRecord(item) && Array.isArray(item.row)
				? (item.row as unknown[])
				: [item],
		)
		.slice(0, 500);
	return {
		columns,
		rows: allRows,
		truncated: rawRows.length > 500,
	};
}

function quoteNeo4jIdentifier(value: string): string {
	return `\`${value.replace(/`/g, "``")}\``;
}

function assertReadOnlyCypher(raw: string): string {
	const query = raw.trim().replace(/;+\s*$/g, "");
	if (!query) throw new Error("缺少参数 query");
	if (query.includes(";")) {
		throw new Error("仅允许单条只读 Cypher 语句");
	}
	const forbidden =
		/\b(CREATE|MERGE|DELETE|DETACH|SET|REMOVE|DROP|ALTER|GRANT|REVOKE|FOREACH|LOAD\s+CSV|CALL\s+apoc\.(?:create|merge|delete|set|remove|refactor|periodic|cypher|do|load|export|import)|CALL\s+dbms\.(?:kill|query|set|create|drop|restart|shutdown))\b/i;
	if (forbidden.test(query)) {
		throw new Error("仅支持只读 Cypher 查询");
	}
	return query;
}

async function runNeo4jTool(
	conn: RemoteMcpConnection,
	endpoint: HttpEndpoint,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "database_info": {
			const result = await neo4jQuery(
				conn,
				endpoint,
				"CALL dbms.components() YIELD name, versions, edition RETURN name, versions, edition",
			);
			return {
				components: result.rows.map((row) => ({
					name: row[0],
					versions: row[1],
					edition: row[2],
				})),
			};
		}
		case "list_labels": {
			const result = await neo4jQuery(
				conn,
				endpoint,
				"CALL db.labels() YIELD label RETURN label ORDER BY label LIMIT 200",
			);
			return {
				labels: result.rows.map((row) => row[0]),
				truncated: result.truncated,
			};
		}
		case "list_relationship_types": {
			const result = await neo4jQuery(
				conn,
				endpoint,
				"CALL db.relationshipTypes() YIELD relationshipType RETURN relationshipType ORDER BY relationshipType LIMIT 200",
			);
			return {
				relationshipTypes: result.rows.map((row) => row[0]),
				truncated: result.truncated,
			};
		}
		case "list_property_keys": {
			const result = await neo4jQuery(
				conn,
				endpoint,
				"CALL db.propertyKeys() YIELD propertyKey RETURN propertyKey ORDER BY propertyKey LIMIT 200",
			);
			return {
				propertyKeys: result.rows.map((row) => row[0]),
				truncated: result.truncated,
			};
		}
		case "sample_nodes": {
			const label = optionalTrimmedString(args.label);
			const limit = clampInt(args.limit, 25, 1, 100);
			const statement = label
				? `MATCH (n:${quoteNeo4jIdentifier(label)}) RETURN n LIMIT ${limit}`
				: `MATCH (n) RETURN n LIMIT ${limit}`;
			const result = await neo4jQuery(conn, endpoint, statement);
			return {
				label: label ?? null,
				nodes: result.rows.map((row) => row[0]),
				truncated: result.truncated,
			};
		}
		case "read_cypher": {
			const query = assertReadOnlyCypher(
				requireTrimmedString(args.query, "query"),
			);
			const parameters =
				parseOptionalObject(args.parameters, "parameters") ?? {};
			return neo4jQuery(conn, endpoint, query, parameters);
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

export async function runVectorTool(
	connection: RemoteMcpConnection,
	tool: string,
	rawArgs: unknown,
): Promise<RemoteToolResponse> {
	try {
		if (!connection || typeof connection !== "object") {
			throw new Error("缺少 connection 参数");
		}
		const type = connection.type as VectorType;
		if (!VECTOR_TYPES.includes(type)) {
			throw new Error(
				`不支持的向量 / 图数据库类型（${VECTOR_TYPES.join(" / ")}）`,
			);
		}
		const normalized: RemoteMcpConnection = connection.url?.trim()
			? { ...connection, url: normalizeConnectionUrl(connection.url) }
			: connection;
		await validateVectorConnection(normalized, type);
		if (typeof tool !== "string" || !tool.trim()) {
			throw new Error("缺少 tool 参数");
		}
		const args = parseOptionalObject(rawArgs, "arguments") ?? {};
		const endpoint = resolveHttpEndpoint(normalized, DEFAULT_PORTS[type]);
		const toolName = tool.trim();
		let result: unknown;
		if (type === "qdrant")
			result = await runQdrantTool(normalized, endpoint, toolName, args);
		else if (type === "milvus")
			result = await runMilvusTool(normalized, endpoint, toolName, args);
		else if (type === "weaviate")
			result = await runWeaviateTool(normalized, endpoint, toolName, args);
		else if (type === "chromadb")
			result = await runChromaTool(normalized, endpoint, toolName, args);
		else result = await runNeo4jTool(normalized, endpoint, toolName, args);
		return textResult(result);
	} catch (error) {
		return operationErrorResult(error);
	}
}
