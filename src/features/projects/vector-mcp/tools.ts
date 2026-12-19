import type {
	RemoteEngineMeta,
	RemoteToolInfo,
} from "#/features/projects/shared/remote-types";

export type VectorType =
	| "qdrant"
	| "milvus"
	| "weaviate"
	| "chromadb"
	| "neo4j";

export const VECTOR_TYPES: VectorType[] = [
	"qdrant",
	"milvus",
	"weaviate",
	"chromadb",
	"neo4j",
];

export const VECTOR_ENGINES: RemoteEngineMeta[] = [
	{
		key: "qdrant",
		label: "Qdrant",
		port: "6333",
		scheme: "http",
		secureScheme: "https",
		envKey: "QDRANT_URL",
		urlPlaceholder: "http://host:6333",
		showToken: true,
		showDatabase: false,
	},
	{
		key: "milvus",
		label: "Milvus",
		port: "19530",
		scheme: "http",
		secureScheme: "https",
		envKey: "MILVUS_URL",
		urlPlaceholder: "http://host:19530",
		showToken: true,
		showDatabase: true,
		databaseLabel: "Database",
		databasePlaceholder: "default",
	},
	{
		key: "weaviate",
		label: "Weaviate",
		port: "8080",
		scheme: "http",
		secureScheme: "https",
		envKey: "WEAVIATE_URL",
		urlPlaceholder: "http://host:8080",
		showToken: true,
		showDatabase: false,
	},
	{
		key: "chromadb",
		label: "ChromaDB",
		port: "8000",
		scheme: "http",
		secureScheme: "https",
		envKey: "CHROMADB_URL",
		urlPlaceholder: "http://host:8000",
		showToken: true,
		showDatabase: true,
		databaseLabel: "Database",
		databasePlaceholder: "default_database",
	},
	{
		key: "neo4j",
		label: "Neo4j",
		port: "7474",
		scheme: "http",
		secureScheme: "https",
		envKey: "NEO4J_URL",
		urlPlaceholder: "http://neo4j:password@host:7474",
		showDatabase: true,
		databaseLabel: "Database",
		databasePlaceholder: "neo4j",
	},
];

function tool(
	name: string,
	description: string,
	descriptionEn: string,
): RemoteToolInfo {
	return { name, description, descriptionEn };
}

export const VECTOR_TOOLS: Record<VectorType, RemoteToolInfo[]> = {
	qdrant: [
		tool(
			"list_collections",
			"列出 Qdrant 中的所有 collection。",
			"List all collections in Qdrant.",
		),
		tool(
			"collection_info",
			"查看指定 collection 的状态、向量数量与配置概要。",
			"Show a collection's status, point count, and config summary.",
		),
		tool(
			"scroll_points",
			"分页浏览 collection 中的 point（支持 withPayload / withVector）。",
			"Scroll points in a collection (supports withPayload / withVector).",
		),
		tool(
			"count_points",
			"统计指定 collection 的 point 数量（可选 filter）。",
			"Count points in a collection (optional filter).",
		),
		tool(
			"search_points",
			"使用向量检索最相似的 point（只读，可选 limit / filter）。",
			"Search similar points by vector (read-only, optional limit / filter).",
		),
	],
	milvus: [
		tool(
			"list_databases",
			"列出 Milvus 中的 database。",
			"List databases in Milvus.",
		),
		tool(
			"list_collections",
			"列出 Milvus 中的 collection。",
			"List collections in Milvus.",
		),
		tool(
			"describe_collection",
			"查看指定 collection 的 schema、索引与字段。",
			"Describe a collection's schema, indexes, and fields.",
		),
		tool(
			"query",
			"按 filter 表达式查询 collection 中的实体（只读）。",
			"Query entities in a collection by filter expression (read-only).",
		),
		tool(
			"search",
			"使用向量检索相似实体（只读）。",
			"Search similar entities by vector (read-only).",
		),
	],
	weaviate: [
		tool(
			"meta",
			"查看 Weaviate 版本与节点信息。",
			"Show Weaviate version and node information.",
		),
		tool(
			"schema",
			"查看 Weaviate schema 中的 class 与属性概要。",
			"Show classes and property summaries in the Weaviate schema.",
		),
		tool(
			"list_objects",
			"列出指定 class 下的对象（只读，最多 200 条）。",
			"List objects under a class (read-only, up to 200).",
		),
		tool(
			"get_object",
			"按 class 与 id 查看单个对象。",
			"Get a single object by class and id.",
		),
	],
	chromadb: [
		tool(
			"list_collections",
			"列出 ChromaDB 中的 collection。",
			"List collections in ChromaDB.",
		),
		tool(
			"collection_info",
			"查看指定 collection 的元数据与配置。",
			"Show metadata and config of a collection.",
		),
		tool(
			"count_collection",
			"统计指定 collection 的文档数量。",
			"Count documents in a collection.",
		),
		tool(
			"get_documents",
			"分页读取 collection 中的文档与 metadata（只读）。",
			"Read documents and metadata from a collection (read-only).",
		),
		tool(
			"query_collection",
			"使用 query vector 检索最相似的文档（只读）。",
			"Query the most similar documents by vector (read-only).",
		),
	],
	neo4j: [
		tool(
			"database_info",
			"查看 Neo4j 版本与 edition。",
			"Show Neo4j version and edition.",
		),
		tool(
			"list_labels",
			"列出图数据库中的节点标签。",
			"List node labels in the graph database.",
		),
		tool(
			"list_relationship_types",
			"列出图数据库中的关系类型。",
			"List relationship types in the graph database.",
		),
		tool(
			"list_property_keys",
			"列出图数据库中的属性键。",
			"List property keys in the graph database.",
		),
		tool(
			"sample_nodes",
			"采样读取节点（可按 label 过滤，最多 100 个）。",
			"Sample nodes (optionally filtered by label, up to 100).",
		),
		tool(
			"read_cypher",
			"执行只读 Cypher 查询（拒绝写操作，建议自带 LIMIT）。",
			"Run a read-only Cypher query (write operations are rejected; add LIMIT).",
		),
	],
};
