import {
	operationErrorResult,
	textResult,
} from "@dam/server-kit/mcp/result.server";
import {
	assertHostAllowed,
	assertMongoSrvAllowed,
	normalizeConnectionUrl,
	resolveHttpEndpoint,
} from "@dam/server-kit/security/remote-network";

/**
 * 远程数据库 MCP 工具执行器（仅服务端使用）
 * 支持 PostgreSQL / MySQL / Redis 的只读工具；连接信息由请求传入，
 * 禁止连接本地/内网地址（SSRF 防护），只读模式禁止写操作。
 */

export type RemoteDbType =
	| "postgres"
	| "mysql"
	| "mariadb"
	| "sqlserver"
	| "mongodb"
	| "redis"
	| "elasticsearch"
	| "clickhouse";

export interface RemoteDbConnection {
	type: RemoteDbType;
	url?: string;
	host?: string;
	port?: number;
	user?: string;
	password?: string;
	database?: string;
	ssl?: boolean;
	/** Elasticsearch API Key（可选，优先于用户名密码） */
	apiKey?: string;
}

export interface DatabaseToolResult {
	content: Array<{ type: "text"; text: string }>;
	isError?: boolean;
}

const MAX_ROWS = 100;

/* ── 连接地址校验（SSRF 防护） ── */

const DB_SCHEMES: Record<RemoteDbType, string[]> = {
	postgres: ["postgres:", "postgresql:"],
	mysql: ["mysql:"],
	mariadb: ["mysql:", "mariadb:"],
	sqlserver: ["sqlserver:", "mssql:"],
	mongodb: ["mongodb:", "mongodb+srv:"],
	redis: ["redis:", "rediss:"],
	elasticsearch: ["http:", "https:"],
	clickhouse: ["http:", "https:", "clickhouse:"],
};

export async function validateRemoteConnection(
	conn: RemoteDbConnection,
): Promise<void> {
	if (!conn || typeof conn !== "object") {
		throw new Error("缺少 connection 参数");
	}
	if (!(conn.type in DB_SCHEMES)) {
		throw new Error(
			"不支持的数据库类型（postgres / mysql / mariadb / sqlserver / mongodb / redis / elasticsearch / clickhouse）",
		);
	}
	if (conn.url?.trim()) {
		let parsed: URL;
		try {
			parsed = new URL(conn.url.trim());
		} catch {
			throw new Error(
				"连接 URL 格式错误：请使用如 postgresql://user:password@host:port/db 的格式（若密码包含 @ : / # 等字符需先做 URL 编码）",
			);
		}
		const schemes = DB_SCHEMES[conn.type];
		if (!schemes.includes(parsed.protocol)) {
			throw new Error(
				`协议 ${parsed.protocol} 与数据库类型 ${conn.type} 不匹配`,
			);
		}
		await assertHostAllowed(parsed.hostname);
		if (parsed.protocol === "mongodb+srv:") {
			await assertMongoSrvAllowed(parsed.hostname);
		}
	} else {
		await assertHostAllowed(conn.host ?? "");
	}
	if (
		conn.port !== undefined &&
		(!Number.isInteger(conn.port) || conn.port < 1 || conn.port > 65535)
	) {
		throw new Error("端口不合法");
	}
}

/* ── 只读 SQL 校验 ── */

const WRITE_KEYWORDS =
	/\b(insert|update|delete|drop|alter|create|truncate|grant|revoke|merge|replace|call|exec|execute|copy|vacuum|lock|outfile|dumpfile|load_file|reindex|refresh)\b/i;

function assertSqlAllowed(sql: string): string {
	const text = sql.trim();
	if (!text) throw new Error("empty SQL");
	const withoutTrailing = text.replace(/;\s*$/, "");
	if (withoutTrailing.includes(";")) {
		throw new Error("多条 SQL 语句不被允许（一次只能执行一条）");
	}
	if (!/^(select|with|show|explain|describe|desc)\b/i.test(withoutTrailing)) {
		throw new Error("只读模式仅允许 SELECT / WITH / SHOW / EXPLAIN / DESCRIBE");
	}
	if (WRITE_KEYWORDS.test(withoutTrailing)) {
		throw new Error("只读模式下禁止包含写操作关键字");
	}
	return withoutTrailing;
}

function assertTableIdentifier(table: string): void {
	if (!/^[A-Za-z0-9_]+(\.[A-Za-z0-9_]+)?$/.test(table)) {
		throw new Error("非法表名（仅支持字母数字下划线，可选 schema.table）");
	}
}

function quotePgIdent(name: string): string {
	return name
		.split(".")
		.map((part) => `"${part.replace(/"/g, "")}"`)
		.join(".");
}

function quoteMysqlIdent(name: string): string {
	return name
		.split(".")
		.map((part) => `\`${part.replace(/`/g, "")}\``)
		.join(".");
}

/* ── 连接封装（每次请求建立并释放） ── */

type PgPool = import("pg").Pool;
type MysqlPool = ReturnType<typeof import("mysql2/promise").createPool>;
type RedisClient = import("ioredis").default;

async function withPg<T>(
	conn: RemoteDbConnection,
	fn: (pool: PgPool) => Promise<T>,
): Promise<T> {
	const pg = (await import("pg")).default;
	const config = conn.url
		? { connectionString: conn.url }
		: {
				host: conn.host,
				port: conn.port || 5432,
				user: conn.user || undefined,
				password: conn.password || undefined,
				database: conn.database || undefined,
			};
	const pool = new pg.Pool({
		...config,
		max: 1,
		connectionTimeoutMillis: 8000,
		idleTimeoutMillis: 5000,
		...(conn.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
	});
	try {
		await pool.query("SELECT 1");
		return await fn(pool);
	} finally {
		await pool.end().catch(() => {});
	}
}

async function withMysql<T>(
	conn: RemoteDbConnection,
	fn: (pool: MysqlPool) => Promise<T>,
): Promise<T> {
	const mysql = (await import("mysql2/promise")).default;
	const url = conn.url?.replace(/^mariadb:/i, "mysql:");
	const pool = url
		? mysql.createPool(url)
		: mysql.createPool({
				host: conn.host,
				port: conn.port || 3306,
				user: conn.user || undefined,
				password: conn.password || undefined,
				database: conn.database || undefined,
				waitForConnections: true,
				connectionLimit: 1,
				connectTimeout: 8000,
				...(conn.ssl ? { ssl: { rejectUnauthorized: false } } : {}),
			});
	try {
		await pool.query("SELECT 1");
		return await fn(pool);
	} finally {
		await pool.end().catch(() => {});
	}
}

async function withRedis<T>(
	conn: RemoteDbConnection,
	fn: (client: RedisClient) => Promise<T>,
): Promise<T> {
	const Redis = (await import("ioredis")).default;
	const options = {
		connectTimeout: 8000,
		maxRetriesPerRequest: 1,
		...(conn.ssl ? { tls: {} } : {}),
	};
	const client = conn.url
		? new Redis(conn.url, options)
		: new Redis({
				host: conn.host,
				port: conn.port || 6379,
				username: conn.user || undefined,
				password: conn.password || undefined,
				db: Number(conn.database) || 0,
				...options,
			});
	try {
		await client.ping();
		return await fn(client);
	} finally {
		client.disconnect();
	}
}

/* ── SQL 查询执行 ── */

async function runPgQuery(pool: PgPool, sql: string) {
	const client = await pool.connect();
	try {
		await client.query("BEGIN");
		await client.query("SET TRANSACTION READ ONLY");
		await client.query("SET LOCAL statement_timeout = 5000");
		const result = await client.query(sql);
		await client.query("COMMIT");
		const rows = result.rows ?? [];
		return {
			columns: (result.fields ?? []).map((field) => field.name),
			rows: rows.slice(0, MAX_ROWS),
			rowCount:
				typeof result.rowCount === "number" ? result.rowCount : rows.length,
			truncated: rows.length > MAX_ROWS,
		};
	} catch (error) {
		try {
			await client.query("ROLLBACK");
		} catch {
			// 忽略 rollback 失败
		}
		throw error;
	} finally {
		client.release();
	}
}

async function runMysqlQuery(pool: MysqlPool, sql: string) {
	const [rows, fields] = await pool.query(sql);
	if (!Array.isArray(rows)) return { raw: rows };
	return {
		columns: Array.isArray(fields) ? fields.map((field) => field.name) : [],
		rows: rows.slice(0, MAX_ROWS),
		rowCount: rows.length,
		truncated: rows.length > MAX_ROWS,
	};
}

function asString(value: unknown, name: string): string {
	if (typeof value !== "string" || value.trim() === "") {
		throw new Error(`缺少参数 ${name}`);
	}
	return value.trim();
}

function optionalString(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() !== ""
		? value.trim()
		: undefined;
}

function optionalInt(value: unknown): number | undefined {
	if (typeof value === "number" && Number.isInteger(value)) return value;
	if (typeof value === "string" && /^\d+$/.test(value.trim()))
		return Number(value.trim());
	return undefined;
}

/* ── PostgreSQL / MySQL 工具 ── */

async function runSqlTool(
	type: "postgres" | "mysql",
	pool: PgPool | MysqlPool,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	const pgPool = pool as PgPool;
	const mysqlPool = pool as MysqlPool;

	switch (tool) {
		case "db_info": {
			if (type === "postgres") {
				const result = await pgPool.query(
					"SELECT version() AS version, current_database() AS database, current_user AS user",
				);
				return { type, ...result.rows[0] };
			}
			const [rows] = await mysqlPool.query(
				"SELECT VERSION() AS version, DATABASE() AS `database`, CURRENT_USER() AS user",
			);
			return { type, ...((rows as Array<Record<string, unknown>>)[0] ?? {}) };
		}
		case "db_status": {
			if (type === "postgres") {
				const result = await pgPool.query(
					`SELECT version() AS version, current_database() AS database, current_user AS user,
					        pg_postmaster_start_time() AS started_at,
					        (SELECT count(*)::int FROM pg_stat_activity WHERE datname = current_database()) AS connections`,
				);
				return result.rows[0] ?? {};
			}
			const [rows] = await mysqlPool.query(
				"SELECT VERSION() AS version, DATABASE() AS `database`, CURRENT_USER() AS user, @@uptime AS uptime_seconds",
			);
			const [connRows] = await mysqlPool.query(
				"SELECT COUNT(*) AS connections FROM information_schema.processlist",
			);
			return {
				...((rows as Array<Record<string, unknown>>)[0] ?? {}),
				...((connRows as Array<Record<string, unknown>>)[0] ?? {}),
			};
		}
		case "list_schemas": {
			if (type === "postgres") {
				const result = await pgPool.query(
					`SELECT schema_name FROM information_schema.schemata
					 WHERE schema_name NOT IN ('pg_catalog', 'information_schema', 'pg_toast')
					 ORDER BY schema_name`,
				);
				return { schemas: result.rows.map((row) => row.schema_name) };
			}
			const [rows] = await mysqlPool.query("SHOW DATABASES");
			return {
				databases: (rows as Array<Record<string, unknown>>).map(
					(row) => row.Database ?? Object.values(row)[0],
				),
			};
		}
		case "list_tables": {
			if (type === "postgres") {
				const result = await pgPool.query(
					`SELECT table_schema, table_name FROM information_schema.tables
					 WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
					 ORDER BY table_schema, table_name LIMIT 200`,
				);
				return { tables: result.rows };
			}
			const [rows] = await mysqlPool.query("SHOW TABLES");
			return { tables: rows };
		}
		case "describe_table": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			if (type === "postgres") {
				const [schema, name] = table.includes(".")
					? table.split(".")
					: ["public", table];
				const result = await pgPool.query(
					`SELECT column_name, data_type, is_nullable, column_default
					 FROM information_schema.columns
					 WHERE table_schema = $1 AND table_name = $2
					 ORDER BY ordinal_position`,
					[schema, name],
				);
				return { table, columns: result.rows };
			}
			const [rows] = await mysqlPool.query(
				`SHOW COLUMNS FROM ${quoteMysqlIdent(table)}`,
			);
			return { table, columns: rows };
		}
		case "list_indexes": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			if (type === "postgres") {
				const [schema, name] = table.includes(".")
					? table.split(".")
					: ["public", table];
				const result = await pgPool.query(
					"SELECT indexname, indexdef FROM pg_indexes WHERE schemaname = $1 AND tablename = $2 ORDER BY indexname",
					[schema, name],
				);
				return { table, indexes: result.rows };
			}
			const [rows] = await mysqlPool.query(
				`SHOW INDEX FROM ${quoteMysqlIdent(table)}`,
			);
			return { table, indexes: rows };
		}
		case "list_foreign_keys": {
			const table = optionalString(args.table);
			if (table) assertTableIdentifier(table);
			if (type === "postgres") {
				const result = await pgPool.query(
					`SELECT tc.table_schema, tc.table_name, kcu.column_name,
					        ccu.table_schema AS foreign_table_schema,
					        ccu.table_name AS foreign_table_name,
					        ccu.column_name AS foreign_column_name
					 FROM information_schema.table_constraints tc
					 JOIN information_schema.key_column_usage kcu
					   ON tc.constraint_name = kcu.constraint_name AND tc.table_schema = kcu.table_schema
					 JOIN information_schema.constraint_column_usage ccu
					   ON ccu.constraint_name = tc.constraint_name AND ccu.table_schema = tc.table_schema
					 WHERE tc.constraint_type = 'FOREIGN KEY'
					   AND ($1::text IS NULL OR tc.table_name = $1)
					 ORDER BY tc.table_schema, tc.table_name LIMIT 200`,
					[table || null],
				);
				return { relations: result.rows };
			}
			const [rows] = await mysqlPool.query(
				`SELECT TABLE_SCHEMA, TABLE_NAME, COLUMN_NAME, REFERENCED_TABLE_SCHEMA, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
				 FROM information_schema.KEY_COLUMN_USAGE
				 WHERE REFERENCED_TABLE_NAME IS NOT NULL AND (? IS NULL OR TABLE_NAME = ?)
				 ORDER BY TABLE_SCHEMA, TABLE_NAME LIMIT 200`,
				[table || null, table || null],
			);
			return { relations: rows };
		}
		case "list_views": {
			if (type === "postgres") {
				const result = await pgPool.query(
					`SELECT table_schema, table_name FROM information_schema.views
					 WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
					 ORDER BY table_schema, table_name LIMIT 200`,
				);
				return { views: result.rows };
			}
			const [rows] = await mysqlPool.query(
				`SELECT TABLE_SCHEMA, TABLE_NAME FROM information_schema.VIEWS
				 WHERE TABLE_SCHEMA = DATABASE() ORDER BY TABLE_SCHEMA, TABLE_NAME LIMIT 200`,
			);
			return { views: rows };
		}
		case "search_schema": {
			const keyword = asString(args.keyword, "keyword").slice(0, 64);
			const pattern = `%${keyword}%`;
			if (type === "postgres") {
				const result = await pgPool.query(
					`SELECT table_schema, table_name, column_name, data_type
					 FROM information_schema.columns
					 WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
					   AND (table_name ILIKE $1 OR column_name ILIKE $1)
					 ORDER BY table_schema, table_name, ordinal_position LIMIT 100`,
					[pattern],
				);
				return { keyword, matches: result.rows };
			}
			const [rows] = await mysqlPool.query(
				`SELECT TABLE_SCHEMA, TABLE_NAME, COLUMN_NAME, DATA_TYPE
				 FROM information_schema.COLUMNS
				 WHERE TABLE_SCHEMA = DATABASE() AND (TABLE_NAME LIKE ? OR COLUMN_NAME LIKE ?)
				 ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION LIMIT 100`,
				[pattern, pattern],
			);
			return { keyword, matches: rows };
		}
		case "table_stats": {
			const table = optionalString(args.table);
			if (table) assertTableIdentifier(table);
			if (type === "postgres") {
				const result = await pgPool.query(
					`SELECT n.nspname AS schema, c.relname AS table_name,
					        c.reltuples::bigint AS estimated_rows,
					        pg_total_relation_size(c.oid) AS total_bytes,
					        pg_size_pretty(pg_total_relation_size(c.oid)) AS total_size
					 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
					 WHERE c.relkind = 'r' AND n.nspname NOT IN ('pg_catalog', 'information_schema')
					   AND ($1::text IS NULL OR c.relname = $1)
					 ORDER BY pg_total_relation_size(c.oid) DESC LIMIT 100`,
					[table || null],
				);
				return { tables: result.rows };
			}
			const [rows] = await mysqlPool.query(
				`SELECT TABLE_SCHEMA AS \`schema\`, TABLE_NAME AS table_name,
				        TABLE_ROWS AS estimated_rows,
				        DATA_LENGTH + INDEX_LENGTH AS total_bytes,
				        ROUND((DATA_LENGTH + INDEX_LENGTH) / 1024 / 1024, 2) AS total_mb
				 FROM information_schema.TABLES
				 WHERE TABLE_SCHEMA = DATABASE() AND (? IS NULL OR TABLE_NAME = ?)
				 ORDER BY total_bytes DESC LIMIT 100`,
				[table || null, table || null],
			);
			return { tables: rows };
		}
		case "sample_rows": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const limit = Math.min(Math.max(optionalInt(args.limit) ?? 5, 1), 50);
			const ident =
				type === "postgres" ? quotePgIdent(table) : quoteMysqlIdent(table);
			const sql = `SELECT * FROM ${ident} LIMIT ${limit}`;
			return type === "postgres"
				? runPgQuery(pgPool, sql)
				: runMysqlQuery(mysqlPool, sql);
		}
		case "count_rows": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const ident =
				type === "postgres" ? quotePgIdent(table) : quoteMysqlIdent(table);
			const sql = `SELECT COUNT(*) AS count FROM ${ident}`;
			const result =
				type === "postgres"
					? await runPgQuery(pgPool, sql)
					: await runMysqlQuery(mysqlPool, sql);
			return { table, result };
		}
		case "query": {
			const safeSql = assertSqlAllowed(asString(args.sql, "sql"));
			return type === "postgres"
				? runPgQuery(pgPool, safeSql)
				: runMysqlQuery(mysqlPool, safeSql);
		}
		case "explain_query": {
			const safeSql = assertSqlAllowed(asString(args.sql, "sql"));
			const planSql = `EXPLAIN ${safeSql}`;
			return type === "postgres"
				? runPgQuery(pgPool, planSql)
				: runMysqlQuery(mysqlPool, planSql);
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── Redis 工具（仅只读命令） ── */

async function runRedisTool(
	redis: RedisClient,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "db_info": {
			const info = await redis.info("server");
			const match = info.match(/^redis_version:(.+)$/m);
			return { type: "redis", version: match ? match[1].trim() : undefined };
		}
		case "redis_dbsize":
			return { keys: await redis.dbsize() };
		case "redis_exists": {
			const keys = Array.isArray(args.keys)
				? args.keys.filter((k): k is string => typeof k === "string")
				: [];
			if (keys.length === 0) throw new Error("缺少参数 keys");
			return {
				keys: keys.slice(0, 50),
				exists: await redis.exists(...keys.slice(0, 50)),
			};
		}
		case "redis_keys": {
			const pattern = optionalString(args.pattern) ?? "*";
			const limit = Math.min(Math.max(optionalInt(args.limit) ?? 100, 1), 500);
			const keys: string[] = [];
			let cursor = "0";
			do {
				const [next, batch] = await redis.scan(
					cursor,
					"MATCH",
					pattern,
					"COUNT",
					100,
				);
				cursor = next;
				keys.push(...batch);
				if (keys.length >= limit) break;
			} while (cursor !== "0");
			return {
				pattern,
				keys: keys.slice(0, limit),
				truncated: keys.length > limit,
			};
		}
		case "redis_get": {
			const key = asString(args.key, "key");
			const type = await redis.type(key);
			if (type === "none") return { key, exists: false };
			if (type === "string") {
				const value = await redis.get(key);
				const truncated = value !== null && value.length > 5000;
				return {
					key,
					type,
					value: truncated ? `${value.slice(0, 5000)}…` : value,
					truncated,
				};
			}
			return { key, type, note: "非 string 类型" };
		}
		case "redis_mget": {
			const keys = Array.isArray(args.keys)
				? args.keys
						.filter((k): k is string => typeof k === "string")
						.slice(0, 50)
				: [];
			if (keys.length === 0) throw new Error("缺少参数 keys");
			const values = await redis.mget(...keys);
			return {
				items: keys.map((key, index) => ({
					key,
					value: values[index] ?? null,
				})),
			};
		}
		case "redis_type":
			return {
				key: asString(args.key, "key"),
				type: await redis.type(asString(args.key, "key")),
			};
		case "redis_ttl":
			return {
				key: asString(args.key, "key"),
				ttl: await redis.ttl(asString(args.key, "key")),
			};
		case "redis_hash_getall": {
			const key = asString(args.key, "key");
			const type = await redis.type(key);
			if (type === "none") return { key, exists: false };
			if (type !== "hash") return { key, type, note: "不是 hash 类型" };
			const total = await redis.hlen(key);
			const entries = Object.entries(await redis.hgetall(key)).slice(0, 200);
			return {
				key,
				fieldCount: total,
				fields: Object.fromEntries(entries),
				truncated: entries.length < total,
			};
		}
		case "redis_list_range": {
			const key = asString(args.key, "key");
			const start = optionalInt(args.start) ?? 0;
			const stop = optionalInt(args.stop) ?? 20;
			const type = await redis.type(key);
			if (type === "none") return { key, exists: false };
			if (type !== "list") return { key, type, note: "不是 list 类型" };
			return {
				key,
				total: await redis.llen(key),
				start,
				stop,
				items: await redis.lrange(key, start, Math.min(stop, start + 199)),
			};
		}
		case "redis_set_members": {
			const key = asString(args.key, "key");
			const type = await redis.type(key);
			if (type === "none") return { key, exists: false };
			if (type !== "set") return { key, type, note: "不是 set 类型" };
			const members = await redis.smembers(key);
			return {
				key,
				memberCount: await redis.scard(key),
				members: members.slice(0, 200),
				truncated: members.length > 200,
			};
		}
		case "redis_zset_range": {
			const key = asString(args.key, "key");
			const start = optionalInt(args.start) ?? 0;
			const stop = optionalInt(args.stop) ?? 20;
			const type = await redis.type(key);
			if (type === "none") return { key, exists: false };
			if (type !== "zset") return { key, type, note: "不是 zset 类型" };
			const flat = await redis.zrange(
				key,
				start,
				Math.min(stop, start + 99),
				"WITHSCORES",
			);
			const items = [];
			for (let i = 0; i < flat.length; i += 2) {
				items.push({ member: flat[i], score: Number(flat[i + 1]) });
			}
			return { key, cardinality: await redis.zcard(key), start, stop, items };
		}
		case "redis_memory_usage":
			return {
				key: asString(args.key, "key"),
				bytes: await redis.memory("USAGE", asString(args.key, "key")),
			};
		case "redis_info": {
			const section = optionalString(args.section) ?? "server";
			const info = await redis.info(section);
			return { section, info: info.slice(0, 8000) };
		}
		case "redis_slowlog": {
			const count = Math.min(Math.max(optionalInt(args.count) ?? 10, 1), 50);
			const entries = (await redis.slowlog("GET", count)) as unknown[];
			return { count: entries.length, entries };
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── SQL Server（mssql） ── */

type SqlServerPool = import("mssql").ConnectionPool;

function clampInt(
	value: unknown,
	fallback: number,
	min: number,
	max: number,
): number {
	const parsed = optionalInt(value);
	if (parsed === undefined) return fallback;
	return Math.min(Math.max(parsed, min), max);
}

function rowsResult(
	rows: Array<Record<string, unknown>>,
	limit = MAX_ROWS,
): {
	columns: string[];
	rows: Array<Record<string, unknown>>;
	rowCount: number;
	truncated: boolean;
} {
	return {
		columns: rows[0] ? Object.keys(rows[0]) : [],
		rows: rows.slice(0, limit),
		rowCount: rows.length,
		truncated: rows.length > limit,
	};
}

function parseTableParts(table: string): { schema: string; name: string } {
	const parts = table.split(".");
	return parts.length === 2
		? { schema: parts[0], name: parts[1] }
		: { schema: "dbo", name: parts[0] };
}

function quoteSqlServerIdent(name: string): string {
	return name
		.split(".")
		.map((part) => `[${part.replace(/\]/g, "]]")}]`)
		.join(".");
}

function sqlServerConfig(conn: RemoteDbConnection) {
	let parsed: URL | null = null;
	if (conn.url?.trim()) {
		try {
			parsed = new URL(conn.url.trim().replace(/^mssql:/i, "sqlserver:"));
		} catch {
			throw new Error("SQL Server 连接 URL 格式错误");
		}
	}
	const server = parsed?.hostname || conn.host?.trim() || "";
	if (!server) throw new Error("连接地址缺少 host");
	const port = parsed?.port ? Number(parsed.port) : conn.port || 1433;
	const user = parsed?.username
		? decodeURIComponent(parsed.username)
		: conn.user?.trim() || "";
	const password = parsed?.password
		? decodeURIComponent(parsed.password)
		: conn.password || "";
	const databaseRaw =
		parsed?.pathname.replace(/^\/+/, "") || conn.database?.trim() || "master";
	const database = decodeURIComponent(databaseRaw) || "master";
	return {
		server,
		port,
		user,
		password: password || undefined,
		database,
		options: {
			encrypt: Boolean(conn.ssl),
			trustServerCertificate: Boolean(conn.ssl),
		},
		connectionTimeout: 8000,
		requestTimeout: 8000,
		pool: { max: 1, min: 0, idleTimeoutMillis: 5000 },
	};
}

async function withSqlServer<T>(
	conn: RemoteDbConnection,
	fn: (pool: SqlServerPool) => Promise<T>,
): Promise<T> {
	const mssql = await import("mssql");
	const pool = await mssql.default.connect(sqlServerConfig(conn));
	try {
		return await fn(pool);
	} finally {
		await pool.close().catch(() => {});
	}
}

async function runSqlServerTool(
	pool: SqlServerPool,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	const mssql = await import("mssql");
	const sqlTypes = mssql.default;
	const queryRows = async (
		text: string,
		bind?: (request: import("mssql").Request) => void,
	): Promise<Array<Record<string, unknown>>> => {
		const request = pool.request();
		bind?.(request);
		const result = await request.query(text);
		return (result.recordset ?? []) as Array<Record<string, unknown>>;
	};

	switch (tool) {
		case "db_info": {
			const rows = await queryRows(
				"SELECT @@VERSION AS version, DB_NAME() AS [database], SUSER_SNAME() AS [user]",
			);
			return { type: "sqlserver", ...(rows[0] ?? {}) };
		}
		case "db_status": {
			const rows = await queryRows(
				"SELECT @@VERSION AS version, DB_NAME() AS [database], SUSER_SNAME() AS [user], sqlserver_start_time AS started_at FROM sys.dm_os_sys_info",
			);
			const connections = await queryRows(
				"SELECT COUNT(*) AS connections FROM sys.dm_exec_sessions",
			);
			return { ...(rows[0] ?? {}), ...(connections[0] ?? {}) };
		}
		case "list_schemas": {
			const rows = await queryRows(
				"SELECT name AS schema_name FROM sys.schemas WHERE name NOT IN ('sys','INFORMATION_SCHEMA','guest') ORDER BY name",
			);
			return { schemas: rows.map((row) => row.schema_name) };
		}
		case "list_tables": {
			const rows = await queryRows(
				"SELECT TABLE_SCHEMA AS table_schema, TABLE_NAME AS table_name FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_TYPE = 'BASE TABLE' AND TABLE_SCHEMA NOT IN ('sys','INFORMATION_SCHEMA') ORDER BY TABLE_SCHEMA, TABLE_NAME",
			);
			return { tables: rows.slice(0, 200) };
		}
		case "describe_table": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const { schema, name } = parseTableParts(table);
			const rows = await queryRows(
				"SELECT COLUMN_NAME AS column_name, DATA_TYPE AS data_type, IS_NULLABLE AS is_nullable, COLUMN_DEFAULT AS column_default FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA = @schema AND TABLE_NAME = @name ORDER BY ORDINAL_POSITION",
				(request) => {
					request.input("schema", sqlTypes.NVarChar, schema);
					request.input("name", sqlTypes.NVarChar, name);
				},
			);
			return { table, columns: rows };
		}
		case "list_indexes": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const { schema, name } = parseTableParts(table);
			const rows = await queryRows(
				"SELECT i.name AS index_name, i.type_desc AS type_desc, i.is_unique AS is_unique, STRING_AGG(c.name, ', ') WITHIN GROUP (ORDER BY ic.key_ordinal) AS columns FROM sys.indexes i JOIN sys.objects o ON i.object_id = o.object_id JOIN sys.schemas s ON o.schema_id = s.schema_id LEFT JOIN sys.index_columns ic ON i.object_id = ic.object_id AND i.index_id = ic.index_id AND ic.is_included_column = 0 LEFT JOIN sys.columns c ON ic.object_id = c.object_id AND ic.column_id = c.column_id WHERE s.name = @schema AND o.name = @name AND i.name IS NOT NULL GROUP BY i.name, i.type_desc, i.is_unique ORDER BY i.name",
				(request) => {
					request.input("schema", sqlTypes.NVarChar, schema);
					request.input("name", sqlTypes.NVarChar, name);
				},
			);
			return { table, indexes: rows };
		}
		case "list_foreign_keys": {
			const table = optionalString(args.table);
			if (table) assertTableIdentifier(table);
			const rows = await queryRows(
				"SELECT s.name AS table_schema, t.name AS table_name, c.name AS column_name, rs.name AS foreign_table_schema, rt.name AS foreign_table_name, rc.name AS foreign_column_name FROM sys.foreign_keys fk JOIN sys.foreign_key_columns fkc ON fk.object_id = fkc.constraint_object_id JOIN sys.tables t ON fk.parent_object_id = t.object_id JOIN sys.schemas s ON t.schema_id = s.schema_id JOIN sys.columns c ON fkc.parent_object_id = c.object_id AND fkc.parent_column_id = c.column_id JOIN sys.tables rt ON fk.referenced_object_id = rt.object_id JOIN sys.schemas rs ON rt.schema_id = rs.schema_id JOIN sys.columns rc ON fkc.referenced_object_id = rc.object_id AND fkc.referenced_column_id = rc.column_id WHERE (@table IS NULL OR t.name = @table) ORDER BY s.name, t.name",
				(request) => {
					request.input("table", sqlTypes.NVarChar, table || null);
				},
			);
			return { relations: rows.slice(0, 200) };
		}
		case "list_views": {
			const rows = await queryRows(
				"SELECT TABLE_SCHEMA AS table_schema, TABLE_NAME AS table_name FROM INFORMATION_SCHEMA.VIEWS WHERE TABLE_SCHEMA NOT IN ('sys','INFORMATION_SCHEMA') ORDER BY TABLE_SCHEMA, TABLE_NAME",
			);
			return { views: rows.slice(0, 200) };
		}
		case "search_schema": {
			const keyword = asString(args.keyword, "keyword").slice(0, 64);
			const rows = await queryRows(
				"SELECT TOP (100) TABLE_SCHEMA AS table_schema, TABLE_NAME AS table_name, COLUMN_NAME AS column_name, DATA_TYPE AS data_type FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_SCHEMA NOT IN ('sys','INFORMATION_SCHEMA') AND (TABLE_NAME LIKE @pattern OR COLUMN_NAME LIKE @pattern) ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION",
				(request) => {
					request.input("pattern", sqlTypes.NVarChar, `%${keyword}%`);
				},
			);
			return { keyword, matches: rows };
		}
		case "table_stats": {
			const table = optionalString(args.table);
			if (table) assertTableIdentifier(table);
			const rows = await queryRows(
				"SELECT s.name AS [schema], t.name AS table_name, SUM(p.rows) AS estimated_rows, SUM(a.total_pages) * 8 * 1024 AS total_bytes FROM sys.tables t JOIN sys.schemas s ON t.schema_id = s.schema_id JOIN sys.indexes i ON t.object_id = i.object_id JOIN sys.partitions p ON i.object_id = p.object_id AND i.index_id = p.index_id JOIN sys.allocation_units a ON p.partition_id = a.container_id WHERE (@table IS NULL OR t.name = @table) GROUP BY s.name, t.name ORDER BY total_bytes DESC",
				(request) => {
					request.input("table", sqlTypes.NVarChar, table || null);
				},
			);
			return { tables: rows.slice(0, 100) };
		}
		case "sample_rows": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const limit = clampInt(args.limit, 5, 1, 50);
			const rows = await queryRows(
				`SELECT TOP (${limit}) * FROM ${quoteSqlServerIdent(table)}`,
			);
			return rowsResult(rows, limit);
		}
		case "count_rows": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const rows = await queryRows(
				`SELECT COUNT(*) AS count FROM ${quoteSqlServerIdent(table)}`,
			);
			return { table, count: rows[0]?.count ?? 0 };
		}
		case "query": {
			const safeSql = assertSqlAllowed(asString(args.sql, "sql"));
			const rows = await queryRows(safeSql);
			return rowsResult(rows);
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── MongoDB（mongodb 驱动） ── */

function buildMongoUrl(conn: RemoteDbConnection): string {
	if (conn.url?.trim()) return conn.url.trim();
	const host = conn.host?.trim();
	if (!host) throw new Error("连接地址缺少 host");
	const port = conn.port || 27017;
	const user = conn.user?.trim();
	const password = conn.password || "";
	const auth = user
		? `${encodeURIComponent(user)}:${encodeURIComponent(password)}@`
		: password
			? `:${encodeURIComponent(password)}@`
			: "";
	const database = conn.database?.trim() || "test";
	const params = conn.ssl ? "?tls=true" : "";
	return `mongodb://${auth}${host}:${port}/${encodeURIComponent(database)}${params}`;
}

function mongoDatabaseName(conn: RemoteDbConnection, url: string): string {
	if (conn.database?.trim()) return conn.database.trim();
	try {
		const path = new URL(url).pathname.replace(/^\/+/, "").split("/")[0];
		if (path) return decodeURIComponent(path);
	} catch {
		// 忽略 URL 解析失败，回退默认库
	}
	return "test";
}

async function withMongo<T>(
	conn: RemoteDbConnection,
	fn: (db: import("mongodb").Db) => Promise<T>,
): Promise<T> {
	const { MongoClient } = await import("mongodb");
	const url = buildMongoUrl(conn);
	const client = new MongoClient(url, {
		serverSelectionTimeoutMS: 8000,
		connectTimeoutMS: 8000,
		...(conn.ssl ? { tls: true } : {}),
	});
	try {
		await client.connect();
		return await fn(client.db(mongoDatabaseName(conn, url)));
	} finally {
		await client.close().catch(() => {});
	}
}

function assertMongoName(value: unknown, label: string): string {
	const name = asString(value, label);
	if (name.length > 120 || name.includes("\0")) {
		throw new Error(`非法 ${label}`);
	}
	return name;
}

function parseOptionalDocument(
	value: unknown,
	label: string,
): Record<string, unknown> {
	if (value === undefined || value === null) return {};
	if (typeof value !== "object" || Array.isArray(value)) {
		throw new Error(`${label} 必须是 JSON 对象`);
	}
	return value as Record<string, unknown>;
}

function mongoValueType(value: unknown): string {
	if (value === null) return "null";
	if (Array.isArray(value)) return "array";
	if (value instanceof Date) return "date";
	if (Buffer.isBuffer(value)) return "binary";
	if (typeof value === "object" && value !== null) {
		const bsonType = (value as { _bsontype?: unknown })._bsontype;
		if (typeof bsonType === "string") return bsonType.toLowerCase();
		return "object";
	}
	return typeof value;
}

async function runMongoTool(
	db: import("mongodb").Db,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "db_info": {
			const buildInfo = (await db.admin().command({ buildInfo: 1 })) as {
				version?: string;
			};
			const ping = (await db.admin().command({ ping: 1 })) as {
				ok?: number;
			};
			return {
				type: "mongodb",
				version: buildInfo.version,
				database: db.databaseName,
				ping: ping.ok === 1,
			};
		}
		case "db_status": {
			try {
				const status = (await db.admin().command({ serverStatus: 1 })) as {
					version?: string;
					uptime?: number;
					connections?: { current?: number };
				};
				return {
					version: status.version,
					uptimeSeconds: status.uptime,
					connections: status.connections?.current ?? null,
					database: db.databaseName,
				};
			} catch {
				const buildInfo = (await db.admin().command({ buildInfo: 1 })) as {
					version?: string;
				};
				return {
					version: buildInfo.version,
					database: db.databaseName,
					note: "serverStatus 权限不足，已降级返回版本信息",
				};
			}
		}
		case "list_databases": {
			const result = (await db.admin().listDatabases({
				nameOnly: true,
			})) as { databases?: Array<{ name?: unknown }> };
			return {
				databases: (result.databases ?? [])
					.map((item) => item.name)
					.filter((name): name is string => typeof name === "string")
					.slice(0, 200),
			};
		}
		case "list_collections": {
			const items = await db.listCollections({}, { nameOnly: false }).toArray();
			return {
				collections: items
					.slice(0, 200)
					.map((item) => ({ name: item.name, type: item.type })),
			};
		}
		case "describe_collection": {
			const collection = assertMongoName(args.collection, "collection");
			const sample = await db.collection(collection).findOne({});
			const indexes = await db.collection(collection).indexes();
			const fields = sample
				? Object.entries(sample).map(([name, value]) => ({
						name,
						type: mongoValueType(value),
					}))
				: [];
			return { collection, fields, indexes };
		}
		case "list_indexes": {
			const collection = assertMongoName(args.collection, "collection");
			const indexes = await db.collection(collection).indexes();
			return { collection, indexes };
		}
		case "search_schema": {
			const keyword = asString(args.keyword, "keyword").slice(0, 64);
			const lower = keyword.toLowerCase();
			const allCollections = (
				await db.listCollections({}, { nameOnly: true }).toArray()
			).map((item) => item.name);
			const matchedCollections = allCollections
				.filter((name) => name.toLowerCase().includes(lower))
				.slice(0, 100);
			const fields: Array<{ collection: string; field: string }> = [];
			for (const collection of allCollections.slice(0, 30)) {
				const sample = await db.collection(collection).findOne({});
				if (!sample) continue;
				for (const field of Object.keys(sample)) {
					if (field.toLowerCase().includes(lower)) {
						fields.push({ collection, field });
					}
				}
				if (fields.length >= 100) break;
			}
			return {
				keyword,
				collections: matchedCollections,
				fields: fields.slice(0, 100),
			};
		}
		case "collection_stats": {
			const collection = assertMongoName(args.collection, "collection");
			const rows = await db
				.collection(collection)
				.aggregate([{ $collStats: { storageStats: {} } }])
				.toArray();
			const stats = (rows[0]?.storageStats ?? {}) as {
				count?: number;
				size?: number;
				storageSize?: number;
				avgObjSize?: number;
				nindexes?: number;
				totalIndexSize?: number;
			};
			return {
				collection,
				count: stats.count,
				size: stats.size,
				storageSize: stats.storageSize,
				avgObjSize: stats.avgObjSize,
				nindexes: stats.nindexes,
				totalIndexSize: stats.totalIndexSize,
			};
		}
		case "sample_docs": {
			const collection = assertMongoName(args.collection, "collection");
			const limit = clampInt(args.limit, 5, 1, 50);
			const filter = parseOptionalDocument(args.filter, "filter");
			const docs = await db
				.collection(collection)
				.find(filter)
				.limit(limit)
				.toArray();
			return { collection, count: docs.length, docs };
		}
		case "count_docs": {
			const collection = assertMongoName(args.collection, "collection");
			const filter = parseOptionalDocument(args.filter, "filter");
			const count = await db.collection(collection).countDocuments(filter);
			return { collection, count };
		}
		case "find_docs": {
			const collection = assertMongoName(args.collection, "collection");
			const limit = clampInt(args.limit, 20, 1, 100);
			const filter = parseOptionalDocument(args.filter, "filter");
			const docs = await db
				.collection(collection)
				.find(filter)
				.limit(limit)
				.toArray();
			return { collection, count: docs.length, docs };
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── HTTP 型数据库公共连接（Elasticsearch / ClickHouse） ── */

/* ── Elasticsearch（REST / fetch） ── */

function toNumberOrNull(value: unknown): number | null {
	const parsed =
		typeof value === "number"
			? value
			: typeof value === "string"
				? Number(value)
				: Number.NaN;
	return Number.isFinite(parsed) ? parsed : null;
}

function assertEsIndex(value: unknown, label = "index"): string {
	const index = asString(value, label);
	if (!/^[A-Za-z0-9._*-]{1,255}$/.test(index)) {
		throw new Error("非法索引名");
	}
	return index;
}

async function esRequest(
	conn: RemoteDbConnection,
	method: "GET" | "POST",
	path: string,
	body?: Record<string, unknown>,
): Promise<unknown> {
	const endpoint = resolveHttpEndpoint(conn, 9200);
	const headers: Record<string, string> = {
		Accept: "application/json",
	};
	if (conn.apiKey?.trim()) {
		headers.Authorization = `ApiKey ${conn.apiKey.trim()}`;
	} else if (endpoint.user || endpoint.password) {
		headers.Authorization = `Basic ${Buffer.from(
			`${endpoint.user}:${endpoint.password}`,
		).toString("base64")}`;
	}
	if (body !== undefined) headers["Content-Type"] = "application/json";
	const response = await fetch(`${endpoint.base}${path}`, {
		method,
		headers,
		body: body !== undefined ? JSON.stringify(body) : undefined,
		signal: AbortSignal.timeout(8000),
	});
	const text = await response.text();
	if (!response.ok) {
		let message = `Elasticsearch HTTP ${response.status}`;
		try {
			const parsed = JSON.parse(text) as {
				error?: string | { reason?: string; type?: string };
			};
			if (typeof parsed.error === "string") message += `: ${parsed.error}`;
			else if (parsed.error?.reason) message += `: ${parsed.error.reason}`;
		} catch {
			if (text) message += `: ${text.slice(0, 300)}`;
		}
		throw new Error(message);
	}
	if (!text) return {};
	try {
		return JSON.parse(text);
	} catch {
		return text;
	}
}

async function runElasticsearchTool(
	conn: RemoteDbConnection,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "db_info": {
			const data = (await esRequest(conn, "GET", "/")) as {
				name?: string;
				cluster_name?: string;
				cluster_uuid?: string;
				tagline?: string;
				version?: { number?: string };
			};
			return {
				type: "elasticsearch",
				name: data.name,
				clusterName: data.cluster_name,
				clusterUuid: data.cluster_uuid,
				version: data.version?.number,
				tagline: data.tagline,
			};
		}
		case "db_status": {
			const data = (await esRequest(conn, "GET", "/_cluster/health")) as {
				cluster_name?: string;
				status?: string;
				number_of_nodes?: number;
				number_of_data_nodes?: number;
				active_primary_shards?: number;
				active_shards?: number;
				relocating_shards?: number;
				initializing_shards?: number;
				unassigned_shards?: number;
			};
			return {
				clusterName: data.cluster_name,
				status: data.status,
				numberOfNodes: data.number_of_nodes,
				numberOfDataNodes: data.number_of_data_nodes,
				activePrimaryShards: data.active_primary_shards,
				activeShards: data.active_shards,
				relocatingShards: data.relocating_shards,
				initializingShards: data.initializing_shards,
				unassignedShards: data.unassigned_shards,
			};
		}
		case "list_indices": {
			const data = (await esRequest(
				conn,
				"GET",
				"/_cat/indices?format=json&bytes=b&h=index,health,status,docs.count,store.size,pri.store.size&s=index",
			)) as Array<Record<string, unknown>>;
			return {
				indices: data.slice(0, 200).map((row) => ({
					index: row.index,
					health: row.health,
					status: row.status,
					docsCount: toNumberOrNull(row["docs.count"]),
					storeSizeBytes: toNumberOrNull(row["store.size"]),
					primaryStoreSizeBytes: toNumberOrNull(row["pri.store.size"]),
				})),
			};
		}
		case "describe_index": {
			const index = assertEsIndex(args.index);
			const data = await esRequest(
				conn,
				"GET",
				`/${encodeURIComponent(index)}/_mapping`,
			);
			return { index, mapping: data };
		}
		case "search_documents": {
			const index = assertEsIndex(args.index);
			const query = parseOptionalDocument(args.query, "query");
			const size = clampInt(args.size, 10, 1, 100);
			const from =
				args.from !== undefined ? clampInt(args.from, 0, 0, 10000) : undefined;
			const body: Record<string, unknown> = {
				query: Object.keys(query).length > 0 ? query : { match_all: {} },
				size,
			};
			if (from !== undefined) body.from = from;
			const data = (await esRequest(
				conn,
				"POST",
				`/${encodeURIComponent(index)}/_search`,
				body,
			)) as {
				took?: number;
				timed_out?: boolean;
				hits?: {
					total?: unknown;
					hits?: Array<{
						_id?: string;
						_score?: number;
						_source?: unknown;
					}>;
				};
			};
			const hits = data.hits?.hits ?? [];
			return {
				index,
				took: data.took,
				timedOut: data.timed_out,
				total: data.hits?.total,
				hits: hits.slice(0, 100).map((hit) => ({
					_id: hit._id,
					_score: hit._score,
					_source: hit._source,
				})),
			};
		}
		case "count_documents": {
			const index = assertEsIndex(args.index);
			const query = parseOptionalDocument(args.query, "query");
			const data = (await esRequest(
				conn,
				"POST",
				`/${encodeURIComponent(index)}/_count`,
				{ query: Object.keys(query).length > 0 ? query : { match_all: {} } },
			)) as { count?: number };
			return { index, count: data.count ?? 0 };
		}
		case "get_document": {
			const index = assertEsIndex(args.index);
			const id = asString(args.id, "id");
			if (id.length > 512) throw new Error("id 过长");
			const data = (await esRequest(
				conn,
				"GET",
				`/${encodeURIComponent(index)}/_doc/${encodeURIComponent(id)}`,
			)) as {
				_index?: string;
				_id?: string;
				found?: boolean;
				_source?: unknown;
			};
			return {
				index: data._index ?? index,
				id: data._id ?? id,
				found: data.found ?? true,
				source: data._source,
			};
		}
		case "list_aliases": {
			const data = (await esRequest(
				conn,
				"GET",
				"/_cat/aliases?format=json&h=alias,index&s=alias",
			)) as Array<Record<string, unknown>>;
			return {
				aliases: data.slice(0, 200).map((row) => ({
					alias: row.alias,
					index: row.index,
				})),
			};
		}
		case "cluster_nodes": {
			const data = (await esRequest(
				conn,
				"GET",
				"/_cat/nodes?format=json&h=name,ip,heap.percent,cpu,load_1m,node.role,master",
			)) as Array<Record<string, unknown>>;
			return { nodes: data.slice(0, 200) };
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── ClickHouse（HTTP 接口） ── */

function sqlStringLiteral(value: string): string {
	return `'${value.replace(/\\/g, "\\\\").replace(/'/g, "''")}'`;
}

function quoteClickHouseIdent(name: string): string {
	return name
		.split(".")
		.map((part) => `\`${part.replace(/`/g, "")}\``)
		.join(".");
}

function clickhouseTableParts(table: string): {
	database: string | null;
	name: string;
} {
	const parts = table.split(".");
	return parts.length === 2
		? { database: parts[0], name: parts[1] }
		: { database: null, name: parts[0] };
}

function clickhouseDatabaseFilter(database: string | null): string {
	return database
		? `database = ${sqlStringLiteral(database)}`
		: "database = currentDatabase()";
}

interface ClickHouseResult {
	data: Array<Record<string, unknown>>;
	meta: Array<{ name?: string; type?: string }>;
	rows?: number;
}

async function clickhouseQuery(
	conn: RemoteDbConnection,
	sqlText: string,
	maxRows = 100,
): Promise<ClickHouseResult> {
	const endpoint = resolveHttpEndpoint(conn, 8123, { clickhouse: "http:" });
	const url = new URL(endpoint.base);
	url.searchParams.set("default_format", "JSON");
	url.searchParams.set("readonly", "1");
	url.searchParams.set("max_execution_time", "5");
	url.searchParams.set("max_result_rows", String(maxRows));
	url.searchParams.set("result_overflow_mode", "break");
	if (conn.database?.trim()) {
		url.searchParams.set("database", conn.database.trim());
	}
	const headers: Record<string, string> = { "Content-Type": "text/plain" };
	if (endpoint.user) headers["X-ClickHouse-User"] = endpoint.user;
	if (endpoint.password) headers["X-ClickHouse-Key"] = endpoint.password;
	const response = await fetch(url, {
		method: "POST",
		headers,
		body: sqlText,
		signal: AbortSignal.timeout(8000),
	});
	const text = await response.text();
	if (!response.ok) {
		throw new Error(
			`ClickHouse HTTP ${response.status}: ${text.slice(0, 300)}`,
		);
	}
	try {
		const parsed = JSON.parse(text) as {
			data?: Array<Record<string, unknown>>;
			meta?: Array<{ name?: string; type?: string }>;
			rows?: number;
		};
		return {
			data: Array.isArray(parsed.data) ? parsed.data : [],
			meta: Array.isArray(parsed.meta) ? parsed.meta : [],
			rows: typeof parsed.rows === "number" ? parsed.rows : undefined,
		};
	} catch {
		return { data: [], meta: [], rows: 0 };
	}
}

function clickhouseRowsResult(
	result: ClickHouseResult,
	limit = MAX_ROWS,
): {
	columns: string[];
	rows: Array<Record<string, unknown>>;
	rowCount: number;
	truncated: boolean;
} {
	const rows = result.data.slice(0, limit);
	const metaColumns = result.meta
		.map((item) => item.name)
		.filter((name): name is string => Boolean(name));
	return {
		columns:
			metaColumns.length > 0
				? metaColumns
				: rows[0]
					? Object.keys(rows[0])
					: [],
		rows,
		rowCount: result.rows ?? result.data.length,
		truncated: (result.rows ?? result.data.length) > rows.length,
	};
}

async function runClickHouseTool(
	conn: RemoteDbConnection,
	tool: string,
	args: Record<string, unknown>,
): Promise<unknown> {
	switch (tool) {
		case "db_info": {
			const result = await clickhouseQuery(
				conn,
				"SELECT version() AS version, currentDatabase() AS database, currentUser() AS user",
			);
			return { type: "clickhouse", ...(result.data[0] ?? {}) };
		}
		case "db_status": {
			const result = await clickhouseQuery(
				conn,
				"SELECT version() AS version, uptime() AS uptime_seconds, (SELECT count() FROM system.processes) AS connections",
			);
			return result.data[0] ?? {};
		}
		case "list_schemas": {
			const result = await clickhouseQuery(
				conn,
				"SELECT name FROM system.databases ORDER BY name",
				200,
			);
			return { schemas: result.data.map((row) => row.name) };
		}
		case "list_tables": {
			const result = await clickhouseQuery(
				conn,
				"SELECT database, name FROM system.tables WHERE database NOT IN ('system','information_schema','INFORMATION_SCHEMA') ORDER BY database, name",
				200,
			);
			return { tables: result.data.slice(0, 200) };
		}
		case "describe_table": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const { database, name } = clickhouseTableParts(table);
			const result = await clickhouseQuery(
				conn,
				`SELECT name AS column_name, type AS data_type, default_expression AS column_default FROM system.columns WHERE ${clickhouseDatabaseFilter(database)} AND table = ${sqlStringLiteral(name)} ORDER BY position`,
				200,
			);
			return { table, columns: result.data };
		}
		case "list_indexes": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const { database, name } = clickhouseTableParts(table);
			try {
				const result = await clickhouseQuery(
					conn,
					`SELECT name, type, expr FROM system.data_skipping_indices WHERE ${clickhouseDatabaseFilter(database)} AND table = ${sqlStringLiteral(name)} ORDER BY name`,
					200,
				);
				return { table, indexes: result.data };
			} catch (error) {
				return {
					table,
					indexes: [],
					note:
						error instanceof Error
							? error.message
							: "无法读取 skipping indexes",
				};
			}
		}
		case "list_views": {
			const result = await clickhouseQuery(
				conn,
				"SELECT database, name, engine FROM system.tables WHERE database NOT IN ('system','information_schema','INFORMATION_SCHEMA') AND engine IN ('View','MaterializedView','LiveView','WindowView') ORDER BY database, name",
				200,
			);
			return { views: result.data.slice(0, 200) };
		}
		case "search_schema": {
			const keyword = asString(args.keyword, "keyword").slice(0, 64);
			const literal = sqlStringLiteral(keyword);
			const result = await clickhouseQuery(
				conn,
				`SELECT database AS table_schema, table AS table_name, name AS column_name, type AS data_type FROM system.columns WHERE database NOT IN ('system','information_schema','INFORMATION_SCHEMA') AND (positionCaseInsensitive(table, ${literal}) > 0 OR positionCaseInsensitive(name, ${literal}) > 0) ORDER BY database, table, position LIMIT 100`,
				100,
			);
			return { keyword, matches: result.data };
		}
		case "table_stats": {
			const table = optionalString(args.table);
			if (table) assertTableIdentifier(table);
			let filter = "";
			if (table) {
				const { database, name } = clickhouseTableParts(table);
				filter = ` AND table = ${sqlStringLiteral(name)}`;
				if (database) {
					filter += ` AND database = ${sqlStringLiteral(database)}`;
				}
			}
			const result = await clickhouseQuery(
				conn,
				`SELECT database AS schema, name AS table_name, total_rows AS estimated_rows, total_bytes AS total_bytes FROM system.tables WHERE database NOT IN ('system','information_schema','INFORMATION_SCHEMA')${filter} ORDER BY total_bytes DESC LIMIT 100`,
				100,
			);
			return { tables: result.data };
		}
		case "sample_rows": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const limit = clampInt(args.limit, 5, 1, 50);
			const result = await clickhouseQuery(
				conn,
				`SELECT * FROM ${quoteClickHouseIdent(table)} LIMIT ${limit}`,
				limit,
			);
			return clickhouseRowsResult(result, limit);
		}
		case "count_rows": {
			const table = asString(args.table, "table");
			assertTableIdentifier(table);
			const result = await clickhouseQuery(
				conn,
				`SELECT count() AS count FROM ${quoteClickHouseIdent(table)}`,
			);
			return { table, count: result.data[0]?.count ?? 0 };
		}
		case "query": {
			const safeSql = assertSqlAllowed(asString(args.sql, "sql"));
			const result = await clickhouseQuery(conn, safeSql, 100);
			return clickhouseRowsResult(result);
		}
		case "explain_query": {
			const safeSql = assertSqlAllowed(asString(args.sql, "sql"));
			const result = await clickhouseQuery(conn, `EXPLAIN ${safeSql}`, 100);
			return clickhouseRowsResult(result);
		}
		default:
			throw new Error(`未知工具: ${tool}`);
	}
}

/* ── 统一入口 ── */

export async function runDatabaseTool(
	connection: RemoteDbConnection,
	tool: string,
	rawArgs: unknown,
): Promise<DatabaseToolResult> {
	try {
		if (typeof tool !== "string" || !tool.trim()) {
			throw new Error("缺少 tool 参数");
		}
		const normalized: RemoteDbConnection = connection.url
			? { ...connection, url: normalizeConnectionUrl(connection.url) }
			: connection;
		await validateRemoteConnection(normalized);
		const args =
			typeof rawArgs === "object" && rawArgs !== null
				? (rawArgs as Record<string, unknown>)
				: {};

		let result: unknown;
		if (normalized.type === "redis") {
			result = await withRedis(normalized, (redis) =>
				runRedisTool(redis, tool.trim(), args),
			);
		} else if (normalized.type === "postgres") {
			result = await withPg(normalized, (pool) =>
				runSqlTool("postgres", pool, tool.trim(), args),
			);
		} else if (normalized.type === "mysql" || normalized.type === "mariadb") {
			result = await withMysql(normalized, (pool) =>
				runSqlTool("mysql", pool, tool.trim(), args),
			);
		} else if (normalized.type === "sqlserver") {
			result = await withSqlServer(normalized, (pool) =>
				runSqlServerTool(pool, tool.trim(), args),
			);
		} else if (normalized.type === "mongodb") {
			result = await withMongo(normalized, (db) =>
				runMongoTool(db, tool.trim(), args),
			);
		} else if (normalized.type === "elasticsearch") {
			result = await runElasticsearchTool(normalized, tool.trim(), args);
		} else if (normalized.type === "clickhouse") {
			result = await runClickHouseTool(normalized, tool.trim(), args);
		} else {
			throw new Error(`不支持的数据库类型: ${normalized.type}`);
		}
		return textResult(result);
	} catch (error) {
		return operationErrorResult(error);
	}
}
