import { Link } from "@tanstack/react-router";
import { BookOpen, KeyRound, Play, ShieldCheck, Terminal } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { useLocale, useM } from "#/lib/locale";
import {
	BLOG_MCP_TOOLS,
	MCP_PERMISSION_META,
} from "#/modules/mcp/contracts/permissions";
import { CopyButton } from "#/modules/mcp/web/components/shared";

/** Blog MCP 套件面板：端点配置 + 令牌引导 + 工具清单 + 实时 Playground */
export function BlogMcpPanel() {
	const m = useM();
	const locale = useLocale();
	const [origin, setOrigin] = useState("");
	useEffect(() => {
		setOrigin(window.location.origin);
	}, []);
	const endpoint = origin ? `${origin}/api/blog` : "/api/blog";

	const claudeSnippet = `claude mcp add --transport http dam-blog ${endpoint} --header "Authorization: Bearer dam_mcp_your_token"`;
	const jsonSnippet = useMemo(
		() =>
			JSON.stringify(
				{
					mcpServers: {
						"dam-blog": {
							type: "http",
							url: endpoint,
							headers: {
								Authorization: "Bearer dam_mcp_your_token",
							},
						},
					},
				},
				null,
				2,
			),
		[endpoint],
	);

	const [toolName, setToolName] = useState("");
	const [argsText, setArgsText] = useState("");
	const [mcpToken, setMcpToken] = useState("");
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
			if (!name) throw new Error(m.mcp_error_tool_name());
			const token = mcpToken.trim();
			if (!token) throw new Error(m.mcp_blog_token_required());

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

			const response = await fetch("/api/blog", {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Accept: "application/json, text/event-stream",
					Authorization: `Bearer ${token}`,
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
				{m.mcp_blog_subtitle()}
			</p>
			<p className="mt-3 max-w-2xl text-sm leading-7 text-(--ink-soft)">
				{m.mcp_blog_desc()}
			</p>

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
						<code className="min-w-0 flex-1 break-all font-mono text-xs text-(--ink-soft)">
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

				<div className="rounded-xl border border-(--line) bg-(--chip-bg) p-4">
					<div className="flex flex-wrap items-center justify-between gap-3">
						<div className="flex items-center gap-2">
							<span className="flex h-7 w-7 items-center justify-center rounded-lg border border-(--chip-line) bg-(--surface) text-(--sakura)">
								<KeyRound size={14} aria-hidden="true" />
							</span>
							<p className="island-kicker !mb-0">
								{m.mcp_blog_token_guide_title()}
							</p>
						</div>
						<div className="flex flex-wrap gap-2">
							<Button asChild size="xs" variant="outline">
								<Link to="/account/mcp/tokens" preload="intent">
									<KeyRound size={12} aria-hidden="true" />
									{m.mcp_blog_token_guide_cta()}
								</Link>
							</Button>
							<Button asChild size="xs" variant="outline">
								<Link to="/account/mcp/permissions" preload="intent">
									<ShieldCheck size={12} aria-hidden="true" />
									{m.mcp_blog_permissions_cta()}
								</Link>
							</Button>
						</div>
					</div>
					<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
						{m.mcp_blog_token_guide_desc()}
					</p>
					<div className="mt-3 rounded-lg border border-(--chip-line) bg-(--surface) px-3 py-2.5">
						<p className="flex items-start gap-2 text-[0.68rem] leading-5 text-(--ink-soft)">
							<BookOpen
								size={13}
								aria-hidden="true"
								className="mt-0.5 shrink-0 text-(--sakura)"
							/>
							<span>{m.mcp_blog_permission_note()}</span>
						</p>
					</div>
				</div>
			</div>

			{/* 工具清单 */}
			<div className="mt-6">
				<p className="island-kicker mb-3">
					{m.mcp_blog_tools_title({ count: `${BLOG_MCP_TOOLS.length}` })}
				</p>
				<ul className="grid gap-2 sm:grid-cols-2">
					{BLOG_MCP_TOOLS.map((item) => {
						const permissionMeta = MCP_PERMISSION_META[item.permission];
						return (
							<li key={item.name}>
								<button
									type="button"
									onClick={() => setToolName(item.name)}
									className="h-full w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2.5 text-left transition-colors hover:border-(--sakura)"
								>
									<div className="flex flex-wrap items-center gap-1.5">
										<p className="font-mono text-xs text-(--sakura)">
											{item.name}
										</p>
										<Badge
											variant="outline"
											className="border-(--chip-line) bg-transparent font-mono text-[0.58rem] text-(--ink-soft)"
										>
											{item.permission}
										</Badge>
										{item.supportsIdempotency && (
											<Badge
												variant="outline"
												className="border-(--sakura)/40 bg-(--sakura)/10 font-mono text-[0.58rem] text-(--sakura)"
											>
												{m.mcp_blog_idempotent_badge()}
											</Badge>
										)}
									</div>
									<p className="mt-1.5 text-xs font-medium text-(--ink)">
										{locale === "en" ? item.titleEn : item.title}
									</p>
									<p className="mt-1 text-xs leading-5 text-(--ink-soft)">
										{locale === "en" ? item.descriptionEn : item.description}
									</p>
									<p className="mt-1.5 text-[0.64rem] leading-5 text-(--ink-soft)/80">
										{m.mcp_blog_permission_label()}:{" "}
										{locale === "en"
											? permissionMeta.labelEn
											: permissionMeta.label}
									</p>
								</button>
							</li>
						);
					})}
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
								placeholder={m.mcp_blog_tool_placeholder()}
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
								placeholder={m.mcp_blog_args_placeholder()}
								className="resize-y rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
						</label>

						<label className="flex flex-col gap-1.5">
							<span className="font-mono text-[0.66rem] text-(--ink-soft)">
								{m.mcp_blog_playground_token_label()}
							</span>
							<input
								type="password"
								autoComplete="off"
								spellCheck={false}
								value={mcpToken}
								onChange={(event) => setMcpToken(event.target.value)}
								placeholder={m.mcp_blog_playground_token_placeholder()}
								className="rounded-lg border border-(--line) bg-(--surface) px-3 py-2 font-mono text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)"
							/>
							<span className="text-[0.68rem] leading-5 text-(--ink-soft)">
								{m.mcp_blog_playground_token_hint()}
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
							{running ? m.mcp_running() : m.mcp_blog_run()}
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
