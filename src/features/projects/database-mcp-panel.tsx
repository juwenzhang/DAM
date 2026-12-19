import { Database, Play, Terminal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "#/components/ui/button";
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

const DB_TOOLS: Record<DbType, Array<{ name: string; description: string }>> = {
	postgres: [
		{
			name: "db_info",
			description: "数据库类型、连接模式、版本与当前库（不含密码）。",
		},
		{
			name: "db_status",
			description: "版本、运行时长、活跃连接数等基础状态。",
		},
		{ name: "list_schemas", description: "列出非系统 schema。" },
		{
			name: "list_tables",
			description: "列出非系统 schema 下的表（最多 200 个）。",
		},
		{
			name: "describe_table",
			description: "查看某张表的字段定义（支持 schema.table）。",
		},
		{ name: "list_indexes", description: "查看某张表的索引定义。" },
		{ name: "list_foreign_keys", description: "查看外键关系（可按表过滤）。" },
		{ name: "list_views", description: "列出视图。" },
		{ name: "search_schema", description: "按关键字模糊搜索表名 / 字段名。" },
		{ name: "table_stats", description: "表的估算行数与占用空间。" },
		{ name: "sample_rows", description: "采样读取表前 N 行（默认 5 行）。" },
		{ name: "count_rows", description: "精确统计表行数。" },
		{
			name: "query",
			description:
				"执行只读 SQL（SELECT/WITH/SHOW/EXPLAIN），最多 100 行；只读事务 + statement_timeout。",
		},
		{
			name: "explain_query",
			description: "对只读 SQL 执行 EXPLAIN 查看执行计划。",
		},
	],
	mysql: [
		{
			name: "db_info",
			description: "数据库类型、连接模式、版本与当前库（不含密码）。",
		},
		{ name: "db_status", description: "版本、运行时长、连接数等基础状态。" },
		{ name: "list_schemas", description: "列出可见的数据库。" },
		{ name: "list_tables", description: "SHOW TABLES 列出当前库的表。" },
		{ name: "describe_table", description: "SHOW COLUMNS 查看表结构。" },
		{ name: "list_indexes", description: "SHOW INDEX 查看表索引。" },
		{ name: "list_foreign_keys", description: "查看外键关系（可按表过滤）。" },
		{ name: "list_views", description: "列出当前库的视图。" },
		{ name: "search_schema", description: "按关键字模糊搜索表名 / 字段名。" },
		{ name: "table_stats", description: "表的估算行数与占用空间。" },
		{ name: "sample_rows", description: "采样读取表前 N 行（默认 5 行）。" },
		{ name: "count_rows", description: "精确统计表行数。" },
		{
			name: "query",
			description:
				"执行只读 SQL（SELECT/SHOW/EXPLAIN/DESCRIBE），最多 100 行。",
		},
		{
			name: "explain_query",
			description: "对只读 SQL 执行 EXPLAIN 查看执行计划。",
		},
	],
	redis: [
		{ name: "db_info", description: "Redis 版本、连接模式与只读状态。" },
		{ name: "redis_dbsize", description: "当前 DB 的 key 数量。" },
		{ name: "redis_exists", description: "检查一个或多个 key 是否存在。" },
		{
			name: "redis_keys",
			description: "用 SCAN 按 pattern 扫描 key（避免阻塞，最多 500 个）。",
		},
		{
			name: "redis_get",
			description: "读取 string key 的值（其他类型返回 type）。",
		},
		{
			name: "redis_mget",
			description: "批量读取多个 key 的值（最多 50 个）。",
		},
		{ name: "redis_type", description: "返回 key 的数据类型。" },
		{ name: "redis_ttl", description: "返回 key 的剩余 TTL。" },
		{
			name: "redis_hash_getall",
			description: "读取 hash 的全部字段（最多 200 个）。",
		},
		{
			name: "redis_list_range",
			description: "读取 list 的区间元素（LRANGE）。",
		},
		{
			name: "redis_set_members",
			description: "读取 set 成员（最多 200 个）。",
		},
		{ name: "redis_zset_range", description: "读取 zset 区间成员及分数。" },
		{ name: "redis_memory_usage", description: "查看 key 占用的内存字节数。" },
		{
			name: "redis_info",
			description: "返回 Redis INFO（默认 section=server）。",
		},
		{ name: "redis_slowlog", description: "读取慢查询日志（SLOWLOG GET）。" },
	],
};

/** Database MCP 页签（远程连接模式）：连接配置 + 工具清单 + 实时执行 */
export function DatabaseMcpPanel() {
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
				throw new Error("请先填写 tool 名称（可点击下方工具清单快捷填入）");
			}
			let args: Record<string, unknown> = {};
			if (argsText.trim()) {
				let parsed: unknown;
				try {
					parsed = JSON.parse(argsText);
				} catch {
					throw new Error("arguments 不是合法的 JSON");
				}
				if (
					typeof parsed !== "object" ||
					parsed === null ||
					Array.isArray(parsed)
				) {
					throw new Error("arguments 必须是 JSON 对象");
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
				throw new Error(text || "tool returned an error");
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
			setError(cause instanceof Error ? cause.message : "调用失败");
		} finally {
			setRunning(false);
		}
	};

	const tools = DB_TOOLS[dbType];

	return (
		<div>
			<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
				{"MODEL CONTEXT PROTOCOL // DATABASE TOOLS (REMOTE)"}
			</p>
			<p className="mt-3 max-w-2xl text-sm leading-7 text-(--ink-soft)">
				数据库 MCP 支持{" "}
				<strong className="text-(--ink)">Redis / PostgreSQL / MySQL</strong>{" "}
				的远程连接与只读工具。填入远程数据库连接信息后，可在下方 Playground
				直接执行。仅允许连接公网远程主机（拒绝本地/内网地址），写操作被禁用。
			</p>

			{/* Endpoint */}
			<div className="mt-5">
				<p className="island-kicker mb-2">Endpoint</p>
				<div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
					<code className="min-w-0 flex-1 truncate font-mono text-xs text-(--sakura)">
						POST {endpoint}
					</code>
					<CopyButton text={endpoint} label="数据库 MCP 端点" />
				</div>
			</div>

			{/* 数据库类型选择 */}
			<div className="mt-4">
				<p className="island-kicker mb-2">Database Type</p>
				<fieldset className="island-shell m-0 inline-flex flex-wrap items-center gap-1 rounded-full p-1">
					<legend className="sr-only">数据库类型</legend>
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
					<p className="island-kicker m-0">Remote Connection</p>
				</div>
				<div className="grid gap-3 sm:grid-cols-2">
					<label className="flex flex-col gap-1.5 sm:col-span-2">
						<span className="font-mono text-[0.66rem] text-(--ink-soft)">
							{dbType === "redis" ? "REDIS_URL" : "DATABASE_URL"}
							（可选，填了则忽略下面分项）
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
					<span>启用 SSL（Supabase / 云数据库通常需要）</span>
				</label>
			</div>

			{/* 生成的连接串 */}
			<div className="mt-4">
				<p className="island-kicker mb-2">Connection String</p>
				<div className="relative rounded-xl border border-(--line) bg-(--chip-bg) p-3">
					<pre className="overflow-x-auto pr-16 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
						{envSnippet}
					</pre>
					<div className="absolute top-2 right-2">
						<CopyButton text={envSnippet} label="连接串" />
					</div>
				</div>
			</div>

			{/* 工具清单（点击填入 tool 名称） */}
			<div className="mt-6">
				<p className="island-kicker mb-3">Tools（点击填入 tool 名称）</p>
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
									{item.description}
								</p>
							</button>
						</li>
					))}
				</ul>
			</div>

			{/* 实时试玩（远程执行） */}
			<div className="mt-6">
				<p className="island-kicker mb-3">Playground</p>
				<div className="rounded-xl border border-(--line) bg-(--chip-bg) p-4">
					<div className="grid gap-3">
						<label className="flex flex-col gap-1.5">
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								Tool（可自由编辑）
							</span>
							<input
								value={toolName}
								onChange={(event) => {
									setToolName(event.target.value);
									setOutput("");
									setError("");
								}}
								placeholder="例如 list_tables"
								className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
						</label>

						<label className="flex flex-col gap-1.5">
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								Arguments（JSON 对象，可自由编辑）
							</span>
							<textarea
								rows={3}
								value={argsText}
								onChange={(event) => setArgsText(event.target.value)}
								placeholder={
									dbType === "redis"
										? '例如 {"key":"user:1"}'
										: '例如 {"table":"users"} 或 {"sql":"SELECT 1"}'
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
							{running ? "执行中…" : "执行远程工具"}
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
