import { ExternalLink, KeyRound, Play, Terminal } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "#/components/ui/button";
import { useLocale, useM } from "#/lib/locale";
import { CopyButton } from "#/modules/mcp/web/components/shared";
import { MCP_TOOLS } from "./tools";

/** GitHub MCP 页签：Endpoint 配置 + 工具清单 + 完全可编辑的实时试玩 */
export function GithubMcpPanel() {
	const m = useM();
	const locale = useLocale();
	const [origin, setOrigin] = useState("");
	useEffect(() => {
		setOrigin(window.location.origin);
	}, []);
	const endpoint = origin ? `${origin}/api/github` : "/api/github";

	const claudeSnippet = `claude mcp add --transport http dam-github ${endpoint} --header "Authorization: Bearer $GITHUB_TOKEN"`;
	const jsonSnippet = JSON.stringify(
		{
			mcpServers: {
				"dam-github": {
					type: "http",
					url: endpoint,
					headers: {
						// biome-ignore lint/suspicious/noTemplateCurlyInString: literal env placeholder for copied client config
						Authorization: "Bearer ${GITHUB_TOKEN}",
					},
				},
			},
		},
		null,
		2,
	);

	// ── 实时试玩面板（无下拉框/默认值，用户自由编辑） ──
	const [toolName, setToolName] = useState("");
	const [argsText, setArgsText] = useState("");
	const [githubToken, setGithubToken] = useState("");

	const tokenGuideSteps = [
		m.mcp_github_token_step_1(),
		m.mcp_github_token_step_2(),
		m.mcp_github_token_step_3(),
		m.mcp_github_token_step_4(),
		m.mcp_github_token_step_5(),
	];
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

			const headers: Record<string, string> = {
				"Content-Type": "application/json",
				Accept: "application/json, text/event-stream",
			};
			const token = githubToken.trim();
			if (token) headers.Authorization = `Bearer ${token}`;

			const response = await fetch("/api/github", {
				method: "POST",
				headers,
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
				throw new Error(payload.error.message ?? m.mcp_error_mcp_error());
			}
			const text = payload.result?.content?.[0]?.text ?? "";
			if (payload.result?.isError) {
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

	return (
		<div>
			<p className="font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
				{m.mcp_github_subtitle()}
			</p>
			<p className="mt-3 max-w-2xl text-sm leading-7 text-(--ink-soft)">
				{m.mcp_github_desc()}
			</p>

			{/* 接入配置 */}
			<div className="mt-5 space-y-3">
				<div>
					<p className="island-kicker mb-2">Endpoint</p>
					<div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
						<code className="min-w-0 flex-1 truncate font-mono text-xs text-(--sakura)">
							POST {endpoint}
						</code>
						<CopyButton text={endpoint} label={m.mcp_endpoint_copy_label()} />
					</div>
				</div>

				<div>
					<p className="island-kicker mb-2">Claude Code CLI</p>
					<div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
						<code className="min-w-0 flex-1 truncate font-mono text-xs text-(--ink-soft)">
							{claudeSnippet}
						</code>
						<CopyButton
							text={claudeSnippet}
							label={m.mcp_github_claude_copy_label()}
						/>
					</div>
				</div>

				<div>
					<p className="island-kicker mb-2">.mcp.json</p>
					<div className="relative rounded-xl border border-(--line) bg-(--chip-bg) p-3">
						<pre className="overflow-x-auto pr-16 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
							{jsonSnippet}
						</pre>
						<div className="absolute top-2 right-2">
							<CopyButton
								text={jsonSnippet}
								label={m.mcp_github_json_copy_label()}
							/>
						</div>
					</div>
				</div>

				<div className="rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2.5">
					<p className="island-kicker mb-1">{m.mcp_github_auth_note_title()}</p>
					<p className="text-xs leading-6 text-(--ink-soft)">
						{m.mcp_github_auth_note_body()}
					</p>
				</div>

				<div className="rounded-xl border border-(--line) bg-(--chip-bg) p-4">
					<div className="flex items-center gap-2">
						<span className="flex h-7 w-7 items-center justify-center rounded-lg border border-(--chip-line) bg-(--surface) text-(--sakura)">
							<KeyRound size={14} aria-hidden="true" />
						</span>
						<p className="island-kicker !mb-0">
							{m.mcp_github_token_guide_title()}
						</p>
					</div>
					<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
						{m.mcp_github_token_guide_desc()}
					</p>
					<ol className="mt-3 space-y-2.5">
						{tokenGuideSteps.map((step, index) => (
							<li
								key={step}
								className="flex gap-2.5 text-xs leading-6 text-(--ink-soft)"
							>
								<span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-(--chip-line) bg-(--surface) font-mono text-[0.62rem] text-(--sakura)">
									{index + 1}
								</span>
								<span>{step}</span>
							</li>
						))}
					</ol>
					<div className="mt-3 flex flex-wrap gap-2">
						<a
							href="https://github.com/settings/personal-access-tokens/new"
							target="_blank"
							rel="noreferrer"
							className="inline-flex items-center gap-1 rounded-lg border border-(--chip-line) bg-(--surface) px-2.5 py-1.5 font-mono text-[0.68rem] text-(--sakura) no-underline transition-colors hover:border-(--sakura)"
						>
							{m.mcp_github_token_guide_link_fine_grained()}
							<ExternalLink size={12} aria-hidden="true" />
						</a>
						<a
							href="https://github.com/settings/tokens/new"
							target="_blank"
							rel="noreferrer"
							className="inline-flex items-center gap-1 rounded-lg border border-(--chip-line) bg-(--surface) px-2.5 py-1.5 font-mono text-[0.68rem] text-(--ink-soft) no-underline transition-colors hover:border-(--sakura)"
						>
							{m.mcp_github_token_guide_link_classic()}
							<ExternalLink size={12} aria-hidden="true" />
						</a>
					</div>
					<p className="mt-3 text-[0.68rem] leading-5 text-(--ink-soft)">
						{m.mcp_github_token_guide_classic()}
					</p>
					<p className="mt-1 text-[0.68rem] leading-5 text-(--ink-soft)">
						{m.mcp_github_token_guide_tip()}
					</p>
				</div>
			</div>

			{/* 工具清单（点击可填入 tool 名称） */}
			<div className="mt-6">
				<p className="island-kicker mb-3">{m.mcp_tools_click()}</p>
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
									{locale === "en" && item.descriptionEn
										? item.descriptionEn
										: item.description}
								</p>
							</button>
						</li>
					))}
				</ul>
			</div>

			{/* 实时试玩 */}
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
								placeholder={m.mcp_tool_placeholder_github()}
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
								placeholder={m.mcp_args_placeholder_github()}
								className="resize-y rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
						</label>

						<label className="flex flex-col gap-1.5">
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								{m.mcp_playground_token_label()}
							</span>
							<input
								type="password"
								autoComplete="off"
								spellCheck={false}
								value={githubToken}
								onChange={(event) => setGithubToken(event.target.value)}
								placeholder={m.mcp_playground_token_placeholder()}
								className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
							<span className="text-[0.68rem] leading-5 text-(--ink-soft)">
								{m.mcp_playground_token_hint()}
							</span>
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
							{running ? m.mcp_running() : m.mcp_run_github()}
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
