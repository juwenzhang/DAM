import { Database, Play, Terminal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "#/components/ui/button";
import { useLocale, useM } from "#/lib/locale";
import { CopyButton } from "./mcp-shared";

type DbType = "postgres" | "mysql" | "redis";

const DB_TYPES: Array<{ key: DbType; label: string }> = [
	{ key: "postgres", label: "PostgreSQL" },
	{ key: "mysql", label: "MySQL" },
	{ key: "redis", label: "Redis" },
];

const PORT_PLACEHOLDER: Record<DbType, string> = {
	postgres: "5432",
	mysql: "3306",
	redis: "6379",
};

const DB_TOOLS: Record<
	DbType,
	Array<{ name: string; description: string; descriptionEn: string }>
> = {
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
};

/** Database MCP 页签（远程连接模式）：连接配置 + 工具清单 + 实时执行 */
export function DatabaseMcpPanel() {
	const m = useM();
	const locale = useLocale();
	const [origin, setOrigin] = useState("");
	useEffect(() => {
		setOrigin(window.location.origin);
	}, []);
	const endpoint = origin ? `${origin}/api/database` : "/api/database";

	const [dbType, setDbType] = useState<DbType>("postgres");
	const [url, setUrl] = useState("");
	const [host, setHost] = useState("");
	const [port, setPort] = useState("");
	const [user, setUser] = useState("");
	const [password, setPassword] = useState("");
	const [database, setDatabase] = useState("");
	const [ssl, setSsl] = useState(false);

	// Playground（无默认值/下拉框，用户自由编辑）
	const [toolName, setToolName] = useState("");
	const [argsText, setArgsText] = useState("");
	const [running, setRunning] = useState(false);
	const [output, setOutput] = useState("");
	const [error, setError] = useState("");
	const [elapsedMs, setElapsedMs] = useState<number | null>(null);

	const connectionString = useMemo(() => {
		if (url.trim()) return url.trim();
		const auth = user.trim()
			? `${encodeURIComponent(user.trim())}${password ? `:${encodeURIComponent(password)}` : ""}@`
			: "";
		const safeHost = host.trim() || "db.example.com";
		const safePort = port.trim() || PORT_PLACEHOLDER[dbType];
		if (dbType === "redis") {
			return `redis://${auth}${safeHost}:${safePort}/${database.trim() || "0"}`;
		}
		const scheme = dbType === "mysql" ? "mysql" : "postgres";
		return `${scheme}://${auth}${safeHost}:${safePort}/${encodeURIComponent(database.trim() || "database")}`;
	}, [dbType, host, port, user, password, database, url]);

	const envSnippet = useMemo(() => {
		const key = dbType === "redis" ? "REDIS_URL" : "DATABASE_URL";
		const value = connectionString.replace(/'/g, "'\\''");
		return `${key}='${value}'`;
	}, [dbType, connectionString]);

	const runPlayground = async () => {
		setRunning(true);
		setError("");
		setOutput("");
		setElapsedMs(null);
		const startedAt = performance.now();

		try {
			const name = toolName.trim();
			if (!name) {
				throw new Error(m.mcp_error_tool_name());
			}
			let args: Record<string, unknown> = {};
			if (argsText.trim()) {
				let parsed: unknown;
				try {
					parsed = JSON.parse(argsText);
				} catch {
					throw new Error(m.mcp_error_invalid_json());
				}
				if (
					typeof parsed !== "object" ||
					parsed === null ||
					Array.isArray(parsed)
				) {
					throw new Error(m.mcp_error_args_object());
				}
				args = parsed as Record<string, unknown>;
			}

			const portNumber = port.trim() ? Number(port.trim()) : undefined;
			const connection = {
				type: dbType,
				url: url.trim() || undefined,
				host: host.trim() || undefined,
				port:
					portNumber !== undefined && Number.isInteger(portNumber)
						? portNumber
						: undefined,
				user: user.trim() || undefined,
				password: password || undefined,
				database: database.trim() || undefined,
				ssl,
			};

			const response = await fetch("/api/database", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				body: JSON.stringify({ connection, tool: name, arguments: args }),
			});

			const payload = (await response.json()) as {
				isError?: boolean;
				content?: Array<{ type: string; text?: string }>;
			};
			const text = payload.content?.[0]?.text ?? "";
			if (payload.isError) {
				throw new Error(text || m.mcp_error_tool_returned());
			}

			let pretty = text;
			try {
				pretty = JSON.stringify(JSON.parse(text), null, 2);
			} catch {
				// 非 JSON 文本直接展示
			}
			setOutput(pretty);
			setElapsedMs(Math.round(performance.now() - startedAt));
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.mcp_error_call_failed(),
			);
		} finally {
			setRunning(false);
		}
	};

	const tools = DB_TOOLS[dbType];

	return (
		<div>
			<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
				{m.mcp_db_subtitle()}
			</p>
			<p className="mt-3 max-w-2xl text-sm leading-7 text-(--ink-soft)">
				{m.mcp_db_desc_prefix()}
				<strong className="text-(--ink)">Redis / PostgreSQL / MySQL</strong>
				{m.mcp_db_desc_suffix()}
			</p>

			{/* Endpoint */}
			<div className="mt-5">
				<p className="island-kicker mb-2">Endpoint</p>
				<div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
					<code className="min-w-0 flex-1 truncate font-mono text-xs text-(--sakura)">
						POST {endpoint}
					</code>
					<CopyButton text={endpoint} label={m.mcp_db_endpoint_copy_label()} />
				</div>
			</div>

			{/* 数据库类型选择 */}
			<div className="mt-4">
				<p className="island-kicker mb-2">Database Type</p>
				<fieldset className="island-shell m-0 inline-flex flex-wrap items-center gap-1 rounded-full p-1">
					<legend className="sr-only">{m.mcp_db_type_legend()}</legend>
					{DB_TYPES.map((item) => (
						<button
							key={item.key}
							type="button"
							onClick={() => setDbType(item.key)}
							aria-pressed={dbType === item.key}
							className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-mono text-[0.7rem] transition-colors ${
								dbType === item.key
									? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
									: "border-transparent text-(--ink-soft) hover:text-(--ink)"
							}`}
						>
							{item.label}
						</button>
					))}
				</fieldset>
			</div>

			{/* 远程连接参数（全部由用户自由填写） */}
			<div className="mt-4 rounded-xl border border-(--line) bg-(--chip-bg) p-4">
				<div className="mb-3 flex flex-wrap items-center gap-2">
					<Database size={13} aria-hidden="true" className="text-(--sakura)" />
					<p className="island-kicker m-0">{m.mcp_db_remote_connection()}</p>
				</div>
				<div className="grid gap-3 sm:grid-cols-2">
					<label className="flex flex-col gap-1.5 sm:col-span-2">
						<span className="font-mono text-[0.66rem] text-(--ink-soft)">
							{m.mcp_db_url_label({
								urlKey: dbType === "redis" ? "REDIS_URL" : "DATABASE_URL",
							})}
						</span>
						<input
							value={url}
							onChange={(event) => setUrl(event.target.value)}
							placeholder={
								dbType === "redis"
									? "redis://:password@host:6379/0"
									: dbType === "mysql"
										? "mysql://user:pass@host:3306/db"
										: "postgres://user:pass@host:5432/db"
							}
							className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
						/>
					</label>

					<label className="flex flex-col gap-1.5">
						<span className="font-mono text-[0.66rem] text-(--ink-soft)">
							Host
						</span>
						<input
							value={host}
							onChange={(event) => setHost(event.target.value)}
							placeholder="db.example.com"
							className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
						/>
					</label>

					<label className="flex flex-col gap-1.5">
						<span className="font-mono text-[0.66rem] text-(--ink-soft)">
							Port
						</span>
						<input
							value={port}
							onChange={(event) => setPort(event.target.value)}
							placeholder={PORT_PLACEHOLDER[dbType]}
							className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
						/>
					</label>

					{dbType !== "redis" && (
						<label className="flex flex-col gap-1.5">
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								User
							</span>
							<input
								value={user}
								onChange={(event) => setUser(event.target.value)}
								placeholder="postgres"
								className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
						</label>
					)}

					<label className="flex flex-col gap-1.5">
						<span className="font-mono text-[0.66rem] text-(--ink-soft)">
							Password
						</span>
						<input
							type="password"
							value={password}
							onChange={(event) => setPassword(event.target.value)}
							placeholder="••••••••"
							className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
						/>
					</label>

					<label className="flex flex-col gap-1.5">
						<span className="font-mono text-[0.66rem] text-(--ink-soft)">
							{dbType === "redis" ? "Redis DB Index" : "Database"}
						</span>
						<input
							value={database}
							onChange={(event) => setDatabase(event.target.value)}
							placeholder={dbType === "redis" ? "0" : "database"}
							className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
						/>
					</label>
				</div>

				<label className="mt-4 flex items-center gap-2.5 text-xs text-(--ink-soft)">
					<input
						type="checkbox"
						checked={ssl}
						onChange={(event) => setSsl(event.target.checked)}
						className="accent-(--sakura)"
					/>
					<span>{m.mcp_db_ssl()}</span>
				</label>
			</div>

			{/* 生成的连接串 */}
			<div className="mt-4">
				<p className="island-kicker mb-2">{m.mcp_db_connection_string()}</p>
				<div className="relative rounded-xl border border-(--line) bg-(--chip-bg) p-3">
					<pre className="overflow-x-auto pr-16 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
						{envSnippet}
					</pre>
					<div className="absolute top-2 right-2">
						<CopyButton
							text={envSnippet}
							label={m.mcp_db_connection_copy_label()}
						/>
					</div>
				</div>
			</div>

			{/* 工具清单（点击填入 tool 名称） */}
			<div className="mt-6">
				<p className="island-kicker mb-3">{m.mcp_tools_click()}</p>
				<ul className="grid gap-2 sm:grid-cols-2">
					{tools.map((item) => (
						<li key={item.name}>
							<button
								type="button"
								onClick={() => setToolName(item.name)}
								className="h-full w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-left transition-colors hover:border-(--sakura)"
							>
								<p className="font-mono text-xs text-(--sakura)">{item.name}</p>
								<p className="mt-1 text-xs leading-5 text-(--ink-soft)">
									{locale === "en" ? item.descriptionEn : item.description}
								</p>
							</button>
						</li>
					))}
				</ul>
			</div>

			{/* 实时试玩（远程执行） */}
			<div className="mt-6">
				<p className="island-kicker mb-3">{m.mcp_playground_title()}</p>
				<div className="rounded-xl border border-(--line) bg-(--chip-bg) p-4">
					<div className="grid gap-3">
						<label className="flex flex-col gap-1.5">
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								{m.mcp_tool_label()}
							</span>
							<input
								value={toolName}
								onChange={(event) => {
									setToolName(event.target.value);
									setOutput("");
									setError("");
								}}
								placeholder={m.mcp_tool_placeholder_db()}
								className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
						</label>

						<label className="flex flex-col gap-1.5">
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								{m.mcp_args_label()}
							</span>
							<textarea
								rows={3}
								value={argsText}
								onChange={(event) => setArgsText(event.target.value)}
								placeholder={
									dbType === "redis"
										? m.mcp_args_placeholder_redis()
										: m.mcp_args_placeholder_sql()
								}
								className="resize-y rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
						</label>
					</div>

					<div className="mt-4 flex flex-wrap items-center gap-3">
						<Button
							type="button"
							size="sm"
							onClick={runPlayground}
							disabled={running}
							className="gap-1.5"
						>
							<Play size={13} aria-hidden="true" />
							{running ? m.mcp_db_running() : m.mcp_db_run()}
						</Button>
						{elapsedMs !== null && (
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								{elapsedMs} ms
							</span>
						)}
					</div>

					{error && (
						<p className="mt-3 rounded-lg border border-rose-400/30 bg-rose-400/10 px-3 py-2 font-mono text-xs text-rose-300">
							{error}
						</p>
					)}

					{output && (
						<div className="mt-3">
							<p className="mb-1.5 inline-flex items-center gap-1.5 font-mono text-[0.66rem] text-(--ink-soft)">
								<Terminal size={12} aria-hidden="true" />
								result.content[0].text
							</p>
							<pre className="max-h-80 overflow-auto rounded-lg border border-(--line) bg-(--void) p-3 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
								{output}
							</pre>
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
