export type DbType =
	| "postgres"
	| "mysql"
	| "mariadb"
	| "sqlserver"
	| "mongodb"
	| "redis"
	| "elasticsearch"
	| "clickhouse";

export interface DbToolInfo {
	name: string;
	description: string;
	descriptionEn: string;
}

export const DB_TYPES: Array<{ key: DbType; label: string }> = [
	{ key: "postgres", label: "PostgreSQL" },
	{ key: "mysql", label: "MySQL" },
	{ key: "mariadb", label: "MariaDB" },
	{ key: "sqlserver", label: "SQL Server" },
	{ key: "mongodb", label: "MongoDB" },
	{ key: "redis", label: "Redis" },
	{ key: "elasticsearch", label: "Elasticsearch" },
	{ key: "clickhouse", label: "ClickHouse" },
];

export const PORT_PLACEHOLDER: Record<DbType, string> = {
	postgres: "5432",
	mysql: "3306",
	mariadb: "3306",
	sqlserver: "1433",
	mongodb: "27017",
	redis: "6379",
	elasticsearch: "9200",
	clickhouse: "8123",
};

export const URL_PLACEHOLDER: Record<DbType, string> = {
	postgres: "postgres://user:pass@host:5432/db",
	mysql: "mysql://user:pass@host:3306/db",
	mariadb: "mariadb://user:pass@host:3306/db",
	sqlserver: "sqlserver://user:pass@host:1433/db",
	mongodb: "mongodb://user:pass@host:27017/db",
	redis: "redis://:password@host:6379/0",
	elasticsearch: "https://user:pass@host:9200",
	clickhouse: "http://user:pass@host:8123/default",
};

export const DATABASE_PLACEHOLDER: Record<DbType, string> = {
	postgres: "database",
	mysql: "database",
	mariadb: "database",
	sqlserver: "master",
	mongodb: "test",
	redis: "0",
	elasticsearch: "(default)",
	clickhouse: "default",
};

export const DB_TOOLS: Record<DbType, DbToolInfo[]> = {
	mariadb: [],
	postgres: [
		{
			name: "db_info",
			description: "数据库类型、连接模式、版本与当前库（不含密码）。",
			descriptionEn:
				"Database type, connection mode, version, and current database (no password).",
		},
		{
			name: "db_status",
			description: "版本、运行时长、活跃连接数等基础状态。",
			descriptionEn: "Basic status: version, uptime, active connections, etc.",
		},
		{
			name: "list_schemas",
			description: "列出非系统 schema。",
			descriptionEn: "List non-system schemas.",
		},
		{
			name: "list_tables",
			description: "列出非系统 schema 下的表（最多 200 个）。",
			descriptionEn: "List tables under non-system schemas (up to 200).",
		},
		{
			name: "describe_table",
			description: "查看某张表的字段定义（支持 schema.table）。",
			descriptionEn: "Describe a table's columns (supports schema.table).",
		},
		{
			name: "list_indexes",
			description: "查看某张表的索引定义。",
			descriptionEn: "Show index definitions for a table.",
		},
		{
			name: "list_foreign_keys",
			description: "查看外键关系（可按表过滤）。",
			descriptionEn:
				"Show foreign-key relationships (optionally filtered by table).",
		},
		{
			name: "list_views",
			description: "列出视图。",
			descriptionEn: "List views.",
		},
		{
			name: "search_schema",
			description: "按关键字模糊搜索表名 / 字段名。",
			descriptionEn: "Fuzzy-search table and column names by keyword.",
		},
		{
			name: "table_stats",
			description: "表的估算行数与占用空间。",
			descriptionEn: "Estimated row count and disk usage for a table.",
		},
		{
			name: "sample_rows",
			description: "采样读取表前 N 行（默认 5 行）。",
			descriptionEn: "Sample the first N rows of a table (default 5).",
		},
		{
			name: "count_rows",
			description: "精确统计表行数。",
			descriptionEn: "Count rows in a table exactly.",
		},
		{
			name: "query",
			description:
				"执行只读 SQL（SELECT/WITH/SHOW/EXPLAIN），最多 100 行；只读事务 + statement_timeout。",
			descriptionEn:
				"Run read-only SQL (SELECT/WITH/SHOW/EXPLAIN), up to 100 rows; read-only transaction + statement_timeout.",
		},
		{
			name: "explain_query",
			description: "对只读 SQL 执行 EXPLAIN 查看执行计划。",
			descriptionEn: "Run EXPLAIN on read-only SQL to inspect the query plan.",
		},
	],
	mysql: [
		{
			name: "db_info",
			description: "数据库类型、连接模式、版本与当前库（不含密码）。",
			descriptionEn:
				"Database type, connection mode, version, and current database (no password).",
		},
		{
			name: "db_status",
			description: "版本、运行时长、连接数等基础状态。",
			descriptionEn: "Basic status: version, uptime, connections, etc.",
		},
		{
			name: "list_schemas",
			description: "列出可见的数据库。",
			descriptionEn: "List visible databases.",
		},
		{
			name: "list_tables",
			description: "SHOW TABLES 列出当前库的表。",
			descriptionEn: "List tables in the current database via SHOW TABLES.",
		},
		{
			name: "describe_table",
			description: "SHOW COLUMNS 查看表结构。",
			descriptionEn: "Inspect table structure via SHOW COLUMNS.",
		},
		{
			name: "list_indexes",
			description: "SHOW INDEX 查看表索引。",
			descriptionEn: "Inspect table indexes via SHOW INDEX.",
		},
		{
			name: "list_foreign_keys",
			description: "查看外键关系（可按表过滤）。",
			descriptionEn:
				"Show foreign-key relationships (optionally filtered by table).",
		},
		{
			name: "list_views",
			description: "列出当前库的视图。",
			descriptionEn: "List views in the current database.",
		},
		{
			name: "search_schema",
			description: "按关键字模糊搜索表名 / 字段名。",
			descriptionEn: "Fuzzy-search table and column names by keyword.",
		},
		{
			name: "table_stats",
			description: "表的估算行数与占用空间。",
			descriptionEn: "Estimated row count and disk usage for a table.",
		},
		{
			name: "sample_rows",
			description: "采样读取表前 N 行（默认 5 行）。",
			descriptionEn: "Sample the first N rows of a table (default 5).",
		},
		{
			name: "count_rows",
			description: "精确统计表行数。",
			descriptionEn: "Count rows in a table exactly.",
		},
		{
			name: "query",
			description:
				"执行只读 SQL（SELECT/SHOW/EXPLAIN/DESCRIBE），最多 100 行。",
			descriptionEn:
				"Run read-only SQL (SELECT/SHOW/EXPLAIN/DESCRIBE), up to 100 rows.",
		},
		{
			name: "explain_query",
			description: "对只读 SQL 执行 EXPLAIN 查看执行计划。",
			descriptionEn: "Run EXPLAIN on read-only SQL to inspect the query plan.",
		},
	],
	redis: [
		{
			name: "db_info",
			description: "Redis 版本、连接模式与只读状态。",
			descriptionEn: "Redis version, connection mode, and read-only status.",
		},
		{
			name: "redis_dbsize",
			description: "当前 DB 的 key 数量。",
			descriptionEn: "Number of keys in the current DB.",
		},
		{
			name: "redis_exists",
			description: "检查一个或多个 key 是否存在。",
			descriptionEn: "Check whether one or more keys exist.",
		},
		{
			name: "redis_keys",
			description: "用 SCAN 按 pattern 扫描 key（避免阻塞，最多 500 个）。",
			descriptionEn:
				"Scan keys by pattern with SCAN (non-blocking, up to 500).",
		},
		{
			name: "redis_get",
			description: "读取 string key 的值（其他类型返回 type）。",
			descriptionEn:
				"Read a string key's value (other types return their type).",
		},
		{
			name: "redis_mget",
			description: "批量读取多个 key 的值（最多 50 个）。",
			descriptionEn: "Read multiple keys in bulk (up to 50).",
		},
		{
			name: "redis_type",
			description: "返回 key 的数据类型。",
			descriptionEn: "Return a key's data type.",
		},
		{
			name: "redis_ttl",
			description: "返回 key 的剩余 TTL。",
			descriptionEn: "Return a key's remaining TTL.",
		},
		{
			name: "redis_hash_getall",
			description: "读取 hash 的全部字段（最多 200 个）。",
			descriptionEn: "Read all fields of a hash (up to 200).",
		},
		{
			name: "redis_list_range",
			description: "读取 list 的区间元素（LRANGE）。",
			descriptionEn: "Read a range of list elements (LRANGE).",
		},
		{
			name: "redis_set_members",
			description: "读取 set 成员（最多 200 个）。",
			descriptionEn: "Read set members (up to 200).",
		},
		{
			name: "redis_zset_range",
			description: "读取 zset 区间成员及分数。",
			descriptionEn: "Read a range of zset members with scores.",
		},
		{
			name: "redis_memory_usage",
			description: "查看 key 占用的内存字节数。",
			descriptionEn: "Show memory usage in bytes for a key.",
		},
		{
			name: "redis_info",
			description: "返回 Redis INFO（默认 section=server）。",
			descriptionEn: "Return Redis INFO (default section=server).",
		},
		{
			name: "redis_slowlog",
			description: "读取慢查询日志（SLOWLOG GET）。",
			descriptionEn: "Read the slow query log (SLOWLOG GET).",
		},
	],
	sqlserver: [
		{
			name: "db_info",
			description: "SQL Server 版本、当前库与登录用户（不含密码）。",
			descriptionEn:
				"SQL Server version, current database, and login user (no password).",
		},
		{
			name: "db_status",
			description: "版本、启动时间、活跃会话数等基础状态。",
			descriptionEn: "Basic status: version, start time, active sessions, etc.",
		},
		{
			name: "list_schemas",
			description: "列出非系统 schema。",
			descriptionEn: "List non-system schemas.",
		},
		{
			name: "list_tables",
			description: "列出非系统 schema 下的表（最多 200 个）。",
			descriptionEn: "List tables under non-system schemas (up to 200).",
		},
		{
			name: "describe_table",
			description: "查看某张表的字段定义（支持 schema.table）。",
			descriptionEn: "Describe a table's columns (supports schema.table).",
		},
		{
			name: "list_indexes",
			description: "查看某张表的索引定义。",
			descriptionEn: "Show index definitions for a table.",
		},
		{
			name: "list_foreign_keys",
			description: "查看外键关系（可按表过滤）。",
			descriptionEn:
				"Show foreign-key relationships (optionally filtered by table).",
		},
		{
			name: "list_views",
			description: "列出视图。",
			descriptionEn: "List views.",
		},
		{
			name: "search_schema",
			description: "按关键字模糊搜索表名 / 字段名。",
			descriptionEn: "Fuzzy-search table and column names by keyword.",
		},
		{
			name: "table_stats",
			description: "表的估算行数与占用空间。",
			descriptionEn: "Estimated row count and disk usage for a table.",
		},
		{
			name: "sample_rows",
			description: "采样读取表前 N 行（默认 5 行）。",
			descriptionEn: "Sample the first N rows of a table (default 5).",
		},
		{
			name: "count_rows",
			description: "精确统计表行数。",
			descriptionEn: "Count rows in a table exactly.",
		},
		{
			name: "query",
			description: "执行只读 SQL（SELECT/WITH），最多 100 行。",
			descriptionEn: "Run read-only SQL (SELECT/WITH), up to 100 rows.",
		},
	],
	mongodb: [
		{
			name: "db_info",
			description: "MongoDB 版本、当前库与连接状态（不含密码）。",
			descriptionEn:
				"MongoDB version, current database, and connection status (no password).",
		},
		{
			name: "db_status",
			description: "版本、运行时长与当前连接数等基础状态。",
			descriptionEn: "Basic status: version, uptime, current connections, etc.",
		},
		{
			name: "list_databases",
			description: "列出可见数据库。",
			descriptionEn: "List visible databases.",
		},
		{
			name: "list_collections",
			description: "列出当前库的集合（最多 200 个）。",
			descriptionEn: "List collections in the current database (up to 200).",
		},
		{
			name: "describe_collection",
			description: "通过样本文档推断集合字段与类型，并返回索引。",
			descriptionEn:
				"Infer collection fields and types from a sample document, plus indexes.",
		},
		{
			name: "list_indexes",
			description: "查看集合的索引定义。",
			descriptionEn: "Show index definitions for a collection.",
		},
		{
			name: "search_schema",
			description: "按关键字搜索集合名与样本文档字段名。",
			descriptionEn:
				"Search collection names and sampled document field names.",
		},
		{
			name: "collection_stats",
			description: "查看集合的文档数、占用空间与索引数。",
			descriptionEn:
				"Show document count, storage size, and index count for a collection.",
		},
		{
			name: "sample_docs",
			description: "采样读取集合文档（默认 5 条）。",
			descriptionEn: "Sample documents from a collection (default 5).",
		},
		{
			name: "count_docs",
			description: "按可选过滤条件统计文档数。",
			descriptionEn: "Count documents with an optional filter.",
		},
		{
			name: "find_docs",
			description: "按过滤条件查询文档（最多 100 条）。",
			descriptionEn: "Find documents by filter (up to 100).",
		},
	],
	elasticsearch: [
		{
			name: "db_info",
			description: "集群名称、版本与节点基本信息。",
			descriptionEn: "Cluster name, version, and basic node info.",
		},
		{
			name: "db_status",
			description: "集群健康状态、节点数与分片状态。",
			descriptionEn: "Cluster health status, node count, and shard status.",
		},
		{
			name: "list_indices",
			description: "列出索引（最多 200 个）及文档数 / 存储大小。",
			descriptionEn:
				"List indices (up to 200) with document counts and store sizes.",
		},
		{
			name: "describe_index",
			description: "查看索引的 mapping 定义。",
			descriptionEn: "Show an index mapping.",
		},
		{
			name: "search_documents",
			description: "执行查询并返回命中文档（最多 100 条）。",
			descriptionEn: "Run a search query and return hits (up to 100).",
		},
		{
			name: "count_documents",
			description: "按可选 query 统计命中文档数。",
			descriptionEn: "Count matching documents with an optional query.",
		},
		{
			name: "get_document",
			description: "按索引与文档 ID 读取单条文档。",
			descriptionEn: "Get a document by index and document ID.",
		},
		{
			name: "list_aliases",
			description: "列出索引别名。",
			descriptionEn: "List index aliases.",
		},
		{
			name: "cluster_nodes",
			description: "列出集群节点角色与基础负载信息。",
			descriptionEn: "List cluster nodes, roles, and basic load info.",
		},
	],
	clickhouse: [
		{
			name: "db_info",
			description: "ClickHouse 版本、当前库与当前用户（不含密码）。",
			descriptionEn:
				"ClickHouse version, current database, and current user (no password).",
		},
		{
			name: "db_status",
			description: "版本、运行时长与当前查询数等基础状态。",
			descriptionEn: "Basic status: version, uptime, current queries, etc.",
		},
		{
			name: "list_schemas",
			description: "列出数据库。",
			descriptionEn: "List databases.",
		},
		{
			name: "list_tables",
			description: "列出非系统数据库下的表（最多 200 个）。",
			descriptionEn: "List tables under non-system databases (up to 200).",
		},
		{
			name: "describe_table",
			description: "查看某张表的字段定义（支持 database.table）。",
			descriptionEn: "Describe a table's columns (supports database.table).",
		},
		{
			name: "list_indexes",
			description: "查看表的 skipping index 定义。",
			descriptionEn: "Show data skipping index definitions for a table.",
		},
		{
			name: "list_views",
			description: "列出视图与物化视图。",
			descriptionEn: "List views and materialized views.",
		},
		{
			name: "search_schema",
			description: "按关键字模糊搜索表名 / 字段名。",
			descriptionEn: "Fuzzy-search table and column names by keyword.",
		},
		{
			name: "table_stats",
			description: "表的估算行数与占用空间。",
			descriptionEn: "Estimated row count and disk usage for a table.",
		},
		{
			name: "sample_rows",
			description: "采样读取表前 N 行（默认 5 行）。",
			descriptionEn: "Sample the first N rows of a table (default 5).",
		},
		{
			name: "count_rows",
			description: "精确统计表行数。",
			descriptionEn: "Count rows in a table exactly.",
		},
		{
			name: "query",
			description: "执行只读 SQL（SELECT/WITH/SHOW/EXPLAIN），最多 100 行。",
			descriptionEn:
				"Run read-only SQL (SELECT/WITH/SHOW/EXPLAIN), up to 100 rows.",
		},
		{
			name: "explain_query",
			description: "对只读 SQL 执行 EXPLAIN 查看执行计划。",
			descriptionEn: "Run EXPLAIN on read-only SQL to inspect the query plan.",
		},
	],
};

DB_TOOLS.mariadb = DB_TOOLS.mysql;
