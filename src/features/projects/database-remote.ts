import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * 远程数据库 MCP 工具执行器（仅服务端使用）
 * 支持 PostgreSQL / MySQL / Redis 的只读工具；连接信息由请求传入，
 * 禁止连接本地/内网地址（SSRF 防护），只读模式禁止写操作。
 */

export type RemoteDbType = "postgres" | "mysql" | "redis";

export interface RemoteDbConnection {
	type: RemoteDbType;
	url?: string;
	host?: string;
	port?: number;
	user?: string;
	password?: string;
	database?: string;
	ssl?: boolean;
}

export interface DatabaseToolResult {
	content: Array<{ type: "text"; text: string }>;
	isError?: boolean;
}

const MAX_ROWS = 100;

/* ── 连接地址校验（SSRF 防护） ── */

function isPrivateIp(ip: string): boolean {
	if (ip.includes(":")) {
		const lower = ip.toLowerCase();
		if (lower === "::1" || lower === "::") return true;
		if (
			lower.startsWith("fe80:") ||
			lower.startsWith("fc") ||
			lower.startsWith("fd")
		) {
			return true;
		}
		const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
		if (mapped) return isPrivateIp(mapped[1]);
		return false;
	}
	const parts = ip.split(".").map(Number);
	if (
		parts.length !== 4 ||
		parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)
	) {
		return true;
	}
	const [a, b] = parts;
	if (a === 0 || a === 10 || a === 127) return true;
	if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
	if (a === 169 && b === 254) return true; // link-local / cloud metadata
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 192 && b === 168) return true;
	if (a === 192 && b === 0 && parts[2] === 0) return true;
	if (a >= 224) return true;
	return false;
}

async function assertHostAllowed(rawHost: string): Promise<void> {
	const host = rawHost
		.trim()
		.toLowerCase()
		.replace(/^\[|\]$/g, "");
	if (!host) throw new Error("连接地址缺少 host");
	if (
		host === "localhost" ||
		host === "metadata.google.internal" ||
		/\.(local|internal|localhost|localdomain|home\.arpa)$/.test(host)
	) {
		throw new Error("不允许连接本地/内网主机");
	}
	if (isIP(host)) {
		if (isPrivateIp(host)) throw new Error("不允许连接本地/内网 IP 地址");
		return;
	}
	let addresses: Array<{ address: string }>;
	try {
		addresses = await lookup(host, { all: true, verbatim: true });
	} catch {
		throw new Error(`无法解析主机: ${host}`);
	}
	if (addresses.length === 0) throw new Error(`无法解析主机: ${host}`);
	for (const { address } of addresses) {
		if (isPrivateIp(address)) {
			throw new Error(`主机 ${host} 解析到内网地址，已拒绝`);
		}
	}
}

/** 容错清理连接 URL：去掉外层引号、误粘贴的 DATABASE_URL=/REDIS_URL= 前缀、空白与换行 */
function normalizeConnectionUrl(raw: string): string {
	let value = raw.trim();
	value = value.replace(/^(?:DATABASE_URL|REDIS_URL)\s*=\s*/i, "");
	value = value.replace(/^['"`<]+|['"`>]+$/g, "");
	value = value.replace(/\s+/g, "");
	return value;
}

export async function validateRemoteConnection(
	conn: RemoteDbConnection,
): Promise<void> {
	if (!conn || typeof conn !== "object") {
		throw new Error("缺少 connection 参数");
	}
	if (!["postgres", "mysql", "redis"].includes(conn.type)) {
		throw new Error("不支持的数据库类型（postgres / mysql / redis）");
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
		const schemes =
			conn.type === "postgres"
				? ["postgres:", "postgresql:"]
				: conn.type === "mysql"
					? ["mysql:"]
					: ["redis:", "rediss:"];
		if (!schemes.includes(parsed.protocol)) {
			throw new Error(
				`协议 ${parsed.protocol} 与数据库类型 ${conn.type} 不匹配`,
			);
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
	const pool = conn.url
		? mysql.createPool(conn.url)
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
	const options = { connectTimeout: 8000, maxRetriesPerRequest: 1 };
	const client = conn.url
		? new Redis(conn.url, options)
		: new Redis({
				host: conn.host,
				port: conn.port || 6379,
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

/* ── 统一入口 ── */

function textResult(data: unknown): DatabaseToolResult {
	return {
		content: [{ type: "text", text: JSON.stringify(data ?? null, null, 2) }],
	};
}

function errorResult(message: string): DatabaseToolResult {
	return { content: [{ type: "text", text: message }], isError: true };
}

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
		} else {
			result = await withMysql(normalized, (pool) =>
				runSqlTool("mysql", pool, tool.trim(), args),
			);
		}
		return textResult(result);
	} catch (error) {
		return errorResult(error instanceof Error ? error.message : String(error));
	}
}
