import { Database, Play, Terminal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Button } from "#/components/ui/button";
import { useLocale, useM } from "#/lib/locale";
import { RemoteMcpClientConfig } from "#/modules/mcp/web/components/client-config";
import { CopyButton } from "#/modules/mcp/web/components/shared";
import {
	DATABASE_PLACEHOLDER,
	DB_TOOLS,
	DB_TYPES,
	type DbType,
	PORT_PLACEHOLDER,
	URL_PLACEHOLDER,
} from "./tools";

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
	const [apiKey, setApiKey] = useState("");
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
		const userValue = user.trim();
		const auth =
			userValue || password
				? `${encodeURIComponent(userValue)}:${encodeURIComponent(password)}@`
				: "";
		const safeHost = host.trim() || "db.example.com";
		const safePort = port.trim() || PORT_PLACEHOLDER[dbType];
		const dbName = database.trim();
		if (dbType === "redis") {
			return `redis://${auth}${safeHost}:${safePort}/${dbName || "0"}`;
		}
		if (dbType === "mongodb") {
			return `mongodb://${auth}${safeHost}:${safePort}/${encodeURIComponent(dbName || "test")}${ssl ? "?tls=true" : ""}`;
		}
		if (dbType === "sqlserver") {
			return `sqlserver://${auth}${safeHost}:${safePort}/${encodeURIComponent(dbName || "master")}`;
		}
		if (dbType === "elasticsearch" || dbType === "clickhouse") {
			return `${ssl ? "https" : "http"}://${auth}${safeHost}:${safePort}`;
		}
		if (dbType === "mariadb") {
			return `mariadb://${auth}${safeHost}:${safePort}/${encodeURIComponent(dbName || "database")}`;
		}
		if (dbType === "mysql") {
			return `mysql://${auth}${safeHost}:${safePort}/${encodeURIComponent(dbName || "database")}`;
		}
		return `postgres://${auth}${safeHost}:${safePort}/${encodeURIComponent(dbName || "database")}`;
	}, [dbType, host, port, user, password, database, url, ssl]);

	const envKey = useMemo(() => {
		if (dbType === "redis") return "REDIS_URL";
		if (dbType === "mongodb") return "MONGODB_URI";
		if (dbType === "elasticsearch") return "ELASTICSEARCH_URL";
		if (dbType === "clickhouse") return "CLICKHOUSE_URL";
		return "DATABASE_URL";
	}, [dbType]);

	const envSnippet = useMemo(() => {
		const value = connectionString.replace(/'/g, "'\\''");
		return `${envKey}='${value}'`;
	}, [envKey, connectionString]);

	const clientConnection = useMemo(() => {
		const connection: Record<string, unknown> = {
			type: dbType,
			url: connectionString,
		};
		if (apiKey.trim()) connection.apiKey = apiKey.trim();
		return connection;
	}, [apiKey, connectionString, dbType]);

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
				apiKey: apiKey.trim() || undefined,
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
			<p className="font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
				{m.mcp_db_subtitle()}
			</p>
			<p className="mt-3 max-w-2xl text-sm leading-7 text-(--ink-soft)">
				{m.mcp_db_desc_prefix()}
				<strong className="text-(--ink)">
					PostgreSQL / MySQL / MariaDB / SQL Server / MongoDB / Redis /
					Elasticsearch / ClickHouse
				</strong>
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

			<RemoteMcpClientConfig
				endpoint={endpoint}
				serverName="dam-database"
				connection={clientConnection}
				sampleToolName={`${dbType}_${DB_TOOLS[dbType][0]?.name ?? "tool"}`}
			/>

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
							{m.mcp_db_url_label({ urlKey: envKey })}
						</span>
						<input
							value={url}
							onChange={(event) => setUrl(event.target.value)}
							placeholder={URL_PLACEHOLDER[dbType]}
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

					{dbType === "elasticsearch" && (
						<label className="flex flex-col gap-1.5 sm:col-span-2">
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								{m.mcp_db_api_key_label()}
							</span>
							<input
								type="password"
								autoComplete="off"
								value={apiKey}
								onChange={(event) => setApiKey(event.target.value)}
								placeholder="ApiKey ..."
								className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
						</label>
					)}

					{dbType !== "elasticsearch" && (
						<label className="flex flex-col gap-1.5">
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								{dbType === "redis" ? "Redis DB Index" : "Database"}
							</span>
							<input
								value={database}
								onChange={(event) => setDatabase(event.target.value)}
								placeholder={DATABASE_PLACEHOLDER[dbType]}
								className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
						</label>
					)}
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
