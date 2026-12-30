import type {
	RagDataStoreDriver,
	RagGraphStoreDriver,
	RagStorageKind,
	RagVectorStoreDriver,
} from "@dam/contracts/knowledge/knowledge";

/**
 * 自定义存储连接串解析（纯函数，不发起网络请求）。
 *
 * 约定：
 * - data-store：postgres:// 或 postgresql:// 连接串
 * - vector-store：
 *   - postgres(ql)://...                            → pgvector
 *   - qdrant://<apiKey>@host:6333?collection=...    → Qdrant（加 qdrant+s:// 或 ?tls=true 使用 HTTPS）
 *   - milvus://<token>@host:19530?collection=...    → Milvus REST v2
 *   - weaviate://<user>:<pass>@host:8080?tls=true   → Weaviate REST / GraphQL
 *   - pinecone://<apiKey>@index-host                → Pinecone（默认 HTTPS）
 *   - http(s)://...                                 → 仅连通性探测（不参与索引）
 * - graph-store：
 *   - neo4j://<user>:<pass>@host:7474/db/neo4j      → Neo4j HTTP 事务接口
 *   - neo4j+s://... 使用 HTTPS；也兼容 http(s)://user:pass@host:7474
 */

export interface ParsedDataStore {
	kind: "data";
	driver: RagDataStoreDriver;
	host: string | null;
	connectionString: string;
}

export interface ParsedVectorStore {
	kind: "vector";
	driver: RagVectorStoreDriver;
	host: string | null;
	/** HTTP 驱动为基地址（无尾部 /），pgvector 为连接串 */
	endpoint: string;
	apiKey?: string;
	username?: string;
	password?: string;
	collection?: string;
	database?: string;
}

export interface ParsedGraphStore {
	kind: "graph";
	driver: RagGraphStoreDriver;
	host: string | null;
	endpoint: string;
	username: string;
	password: string;
	database: string;
}

export type ParsedStorage =
	| ParsedDataStore
	| ParsedVectorStore
	| ParsedGraphStore;

export const DEFAULT_VECTOR_COLLECTION = "dam_rag_chunks";

function trimUrl(value: string): string {
	return value.trim().replace(/^['"`<]+|['"`>]+$/g, "");
}

function parseUrl(raw: string): URL {
	try {
		return new URL(raw);
	} catch {
		throw new Error("存储地址不是合法 URL");
	}
}

function requireHost(parsed: URL, label: string): string {
	if (!parsed.hostname) throw new Error(`${label} 缺少主机名`);
	return parsed.hostname;
}

function parseBoolFlag(value: string | null): boolean {
	return value === "true" || value === "1" || value === "yes";
}

function normalizeCollection(value: string | null): string {
	const trimmed = (value ?? "").trim();
	if (!trimmed) return DEFAULT_VECTOR_COLLECTION;
	if (!/^[A-Za-z0-9_-]{1,64}$/.test(trimmed)) {
		throw new Error(
			"collection 名称仅支持字母、数字、下划线和中划线，长度不超过 64",
		);
	}
	return trimmed;
}

function decodePart(value: string): string {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

function parseDataStore(raw: string): ParsedDataStore {
	const parsed = parseUrl(raw);
	if (parsed.protocol !== "postgres:" && parsed.protocol !== "postgresql:") {
		throw new Error("data-store 目前仅支持 postgres / postgresql 连接串");
	}
	const hostname = requireHost(parsed, "data-store");
	return {
		kind: "data",
		driver: "postgres",
		host: parsed.port ? `${hostname}:${parsed.port}` : hostname,
		connectionString: raw,
	};
}

function parseVectorStore(raw: string): ParsedVectorStore {
	const parsed = parseUrl(raw);
	const protocol = parsed.protocol.replace(/:$/, "");
	if (protocol === "postgres" || protocol === "postgresql") {
		const hostname = requireHost(parsed, "vector-store");
		return {
			kind: "vector",
			driver: "pgvector",
			host: parsed.port ? `${hostname}:${parsed.port}` : hostname,
			endpoint: raw,
		};
	}
	if (protocol === "http" || protocol === "https") {
		const hostname = requireHost(parsed, "vector-store");
		return {
			kind: "vector",
			driver: "http",
			host: parsed.port ? `${hostname}:${parsed.port}` : hostname,
			endpoint: raw.replace(/\/+$/, ""),
		};
	}
	if (protocol === "qdrant" || protocol === "qdrant+s") {
		const hostname = requireHost(parsed, "qdrant://");
		const tls =
			protocol === "qdrant+s" ||
			parseBoolFlag(parsed.searchParams.get("tls")) ||
			parsed.port === "443";
		const apiKey =
			decodePart(parsed.username) ||
			parsed.searchParams.get("apiKey")?.trim() ||
			undefined;
		return {
			kind: "vector",
			driver: "qdrant",
			host: parsed.port ? `${hostname}:${parsed.port}` : hostname,
			endpoint: `${tls ? "https" : "http"}://${parsed.host}`,
			apiKey,
			collection: normalizeCollection(parsed.searchParams.get("collection")),
		};
	}
	if (protocol === "milvus" || protocol === "milvus+s") {
		const hostname = requireHost(parsed, "milvus://");
		const tls =
			protocol === "milvus+s" || parseBoolFlag(parsed.searchParams.get("tls"));
		const port = parsed.port || (tls ? "443" : "19530");
		const username = decodePart(parsed.username);
		const password = decodePart(parsed.password);
		const token = username
			? password
				? `${username}:${password}`
				: username
			: parsed.searchParams.get("token")?.trim() || undefined;
		return {
			kind: "vector",
			driver: "milvus",
			host: `${hostname}:${port}`,
			endpoint: `${tls ? "https" : "http"}://${hostname}:${port}`,
			apiKey: token,
			database: parsed.searchParams.get("db")?.trim() || undefined,
			collection: normalizeCollection(parsed.searchParams.get("collection")),
		};
	}
	if (protocol === "weaviate" || protocol === "weaviate+s") {
		const hostname = requireHost(parsed, "weaviate://");
		const tls =
			protocol === "weaviate+s" ||
			parseBoolFlag(parsed.searchParams.get("tls"));
		const port = parsed.port || (tls ? "443" : "8080");
		const username = decodePart(parsed.username) || undefined;
		const password = decodePart(parsed.password) || undefined;
		const apiKey = parsed.searchParams.get("apiKey")?.trim() || undefined;
		return {
			kind: "vector",
			driver: "weaviate",
			host: `${hostname}:${port}`,
			endpoint: `${tls ? "https" : "http"}://${hostname}:${port}`,
			username,
			password,
			apiKey,
			collection: normalizeCollection(parsed.searchParams.get("collection")),
		};
	}
	if (protocol === "pinecone") {
		const hostname = requireHost(parsed, "pinecone://");
		const apiKey =
			decodePart(parsed.username) ||
			parsed.searchParams.get("apiKey")?.trim() ||
			"";
		if (!apiKey) {
			throw new Error(
				"pinecone:// 需要形如 pinecone://<apiKey>@index-host 的连接串",
			);
		}
		const tls = parsed.searchParams.get("tls") !== "false";
		return {
			kind: "vector",
			driver: "pinecone",
			host: parsed.port ? `${hostname}:${parsed.port}` : hostname,
			endpoint: `${tls ? "https" : "http"}://${parsed.host}`,
			apiKey,
			collection: normalizeCollection(parsed.searchParams.get("collection")),
		};
	}
	throw new Error(
		"vector-store 仅支持 postgres(ql)://（pgvector）、qdrant://、milvus://、weaviate://、pinecone:// 或 http(s):// 地址",
	);
}

function parseGraphStore(raw: string): ParsedGraphStore {
	const parsed = parseUrl(raw);
	const protocol = parsed.protocol.replace(/:$/, "");
	if (protocol === "bolt" || protocol === "bolt+s" || protocol === "bolt+ssc") {
		throw new Error(
			"graph-store 使用 Neo4j HTTP 事务接口，请填写 neo4j://user:password@host:7474 或 neo4j+s://... ，不支持 bolt:// 连接串",
		);
	}
	const isNative =
		protocol === "neo4j" || protocol === "neo4j+s" || protocol === "neo4j+ssc";
	const isHttp = protocol === "http" || protocol === "https";
	if (!isNative && !isHttp) {
		throw new Error(
			"graph-store 仅支持 neo4j://、neo4j+s:// 或 http(s):// 连接串（Neo4j HTTP 事务接口）",
		);
	}
	const hostname = requireHost(parsed, "graph-store");
	const username = decodePart(parsed.username);
	const password = decodePart(parsed.password);
	if (!username || !password) {
		throw new Error(
			"graph-store 需要包含用户名和密码，例如 neo4j://neo4j:password@host:7474",
		);
	}
	const tls = isHttp
		? protocol === "https"
		: protocol === "neo4j+s" || protocol === "neo4j+ssc";
	let port: string;
	if (isHttp) {
		port = parsed.port;
	} else {
		port = parsed.port || (tls ? "7474" : "7474");
	}
	const hostPart = port ? `${hostname}:${port}` : hostname;
	const pathMatch = parsed.pathname.match(/^\/db\/([^/]+)\/?$/);
	const database =
		pathMatch?.[1] || parsed.searchParams.get("database")?.trim() || "neo4j";
	if (isNative && parsed.pathname && parsed.pathname !== "/" && !pathMatch) {
		throw new Error("graph-store 路径仅支持 /db/<database>");
	}
	const basePath = `/db/${database}`;
	return {
		kind: "graph",
		driver: "neo4j",
		host: hostPart,
		endpoint: `${tls ? "https" : "http"}://${hostPart}${basePath}`,
		username,
		password,
		database,
	};
}

export function parseStorageUrl(
	kind: RagStorageKind,
	rawUrl: string,
): ParsedStorage {
	const url = trimUrl(rawUrl);
	if (!url) throw new Error("缺少存储地址");
	if (kind === "data") return parseDataStore(url);
	if (kind === "vector") return parseVectorStore(url);
	return parseGraphStore(url);
}

export interface StorageUrlDescription {
	driver: string | null;
	host: string | null;
}

export function describeStorageUrl(
	kind: RagStorageKind,
	rawUrl: string | null | undefined,
): StorageUrlDescription {
	if (!rawUrl) return { driver: null, host: null };
	try {
		const parsed = parseStorageUrl(kind, rawUrl);
		return { driver: parsed.driver, host: parsed.host };
	} catch {
		try {
			const parsed = new URL(trimUrl(rawUrl));
			return { driver: null, host: parsed.host || null };
		} catch {
			return { driver: null, host: null };
		}
	}
}

/** 抹掉错误消息中的连接串与凭据 */
export function sanitizeStorageError(error: unknown): string {
	const raw = error instanceof Error ? error.message : "未知错误";
	return raw.replace(
		/\b(?:postgres(?:ql)?|https?|qdrant(?:\+s)?|milvus(?:\+s)?|weaviate(?:\+s)?|pinecone|neo4j(?:\+(?:s|ssc))?):\/\/\S+/gi,
		"<url>",
	);
}
