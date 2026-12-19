import { Play, Terminal } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "#/components/ui/button";
import { CopyButton } from "./mcp-shared";
import { MCP_TOOLS } from "./mcp-tools";

/** GitHub MCP 页签：Endpoint 配置 + 工具清单 + 完全可编辑的实时试玩 */
export function GithubMcpPanel() {
	const [origin, setOrigin] = useState("");
	useEffect(() => {
		setOrigin(window.location.origin);
	}, []);
	const endpoint = origin ? `${origin}/api/github` : "/api/github";

	const claudeSnippet = `claude mcp add --transport http dam-github ${endpoint}`;
	const jsonSnippet = JSON.stringify(
		{
			mcpServers: {
				"dam-github": {
					type: "http",
					url: endpoint,
				},
			},
		},
		null,
		2,
	);

	// ── 实时试玩面板（无下拉框/默认值，用户自由编辑） ──
	const [toolName, setToolName] = useState("");
	const [argsText, setArgsText] = useState("");
	const [running, setRunning] = useState(false);
	const [output, setOutput] = useState("");
	const [error, setError] = useState("");
	const [elapsedMs, setElapsedMs] = useState<number | null>(null);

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

			const response = await fetch("/api/github", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
				},
				body: JSON.stringify({
					jsonrpc: "2.0",
					id: Date.now(),
					method: "tools/call",
					params: { name, arguments: args },
				}),
			});

			const payload = (await response.json()) as {
				error?: { message?: string };
				result?: {
					isError?: boolean;
					content?: Array<{ type: string; text?: string }>;
				};
			};

			if (payload.error) {
				throw new Error(payload.error.message ?? "MCP error");
			}
			const text = payload.result?.content?.[0]?.text ?? "";
			if (payload.result?.isError) {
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

	return (
		<div>
			<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
				{"MODEL CONTEXT PROTOCOL // GITHUB TOOLS"}
			</p>
			<p className="mt-3 max-w-2xl text-sm leading-7 text-(--ink-soft)">
				本站的 GitHub
				查询能力（仓库、提交、diff、活动、README、代码、语言统计）已 MCP
				化。把你的 MCP 客户端（Claude Code / Cursor
				等）指向下面的端点，配置你自己的客户端，即可直接调用这些工具；也可以在下方实时试玩。
			</p>

			{/* 接入配置 */}
			<div className="mt-5 space-y-3">
				<div>
					<p className="island-kicker mb-2">Endpoint</p>
					<div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
						<code className="min-w-0 flex-1 truncate font-mono text-xs text-(--sakura)">
							POST {endpoint}
						</code>
						<CopyButton text={endpoint} label="端点地址" />
					</div>
				</div>

				<div>
					<p className="island-kicker mb-2">Claude Code CLI</p>
					<div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
						<code className="min-w-0 flex-1 truncate font-mono text-xs text-(--ink-soft)">
							{claudeSnippet}
						</code>
						<CopyButton text={claudeSnippet} label="Claude Code 配置命令" />
					</div>
				</div>

				<div>
					<p className="island-kicker mb-2">.mcp.json</p>
					<div className="relative rounded-xl border border-(--line) bg-(--chip-bg) p-3">
						<pre className="overflow-x-auto pr-16 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
							{jsonSnippet}
						</pre>
						<div className="absolute top-2 right-2">
							<CopyButton text={jsonSnippet} label=".mcp.json 配置" />
						</div>
					</div>
				</div>
			</div>

			{/* 工具清单（点击可填入 tool 名称） */}
			<div className="mt-6">
				<p className="island-kicker mb-3">Tools（点击填入 tool 名称）</p>
				<ul className="grid gap-2 sm:grid-cols-2">
					{MCP_TOOLS.map((item) => (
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

			{/* 实时试玩 */}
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
								placeholder="例如 get_activity"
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
								placeholder='例如 {"owner":"juwenzhang","repo":"searchlight"}'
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
							{running ? "运行中…" : "运行 tools/call"}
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
