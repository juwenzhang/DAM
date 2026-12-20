import { useMemo } from "react";
import { useM } from "#/lib/locale";
import { CopyButton } from "./shared";

interface RemoteMcpClientConfigProps {
	endpoint: string;
	serverName: string;
	connection: Record<string, unknown>;
	sampleToolName?: string;
}

/**
 * 远程连接类 MCP 套件的客户端配置示例：
 * 客户端配置只包含端点，连接信息在每次 tools/call 的 arguments.connection 中动态传入。
 */
export function RemoteMcpClientConfig({
	endpoint,
	serverName,
	connection,
	sampleToolName,
}: RemoteMcpClientConfigProps) {
	const m = useM();

	const { claudeSnippet, jsonSnippet, callSnippet } = useMemo(
		() => ({
			claudeSnippet: `claude mcp add --transport http ${serverName} ${endpoint}`,
			jsonSnippet: JSON.stringify(
				{
					mcpServers: {
						[serverName]: {
							type: "http",
							url: endpoint,
						},
					},
				},
				null,
				2,
			),
			callSnippet: JSON.stringify(
				{
					name: sampleToolName ?? `${serverName.replace(/^dam-/, "")}_tool`,
					arguments: { connection },
				},
				null,
				2,
			),
		}),
		[connection, endpoint, sampleToolName, serverName],
	);

	return (
		<div className="mt-5 space-y-3">
			<div>
				<p className="island-kicker mb-2">Claude Code CLI</p>
				<div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
					<code className="min-w-0 flex-1 truncate font-mono text-xs text-(--ink-soft)">
						{claudeSnippet}
					</code>
					<CopyButton
						text={claudeSnippet}
						label={m.mcp_client_claude_copy_label()}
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
							label={m.mcp_client_json_copy_label()}
						/>
					</div>
				</div>
			</div>

			<div>
				<p className="island-kicker mb-2">{m.mcp_client_call_label()}</p>
				<div className="relative rounded-xl border border-(--line) bg-(--chip-bg) p-3">
					<pre className="overflow-x-auto pr-16 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
						{callSnippet}
					</pre>
					<div className="absolute top-2 right-2">
						<CopyButton
							text={callSnippet}
							label={m.mcp_client_call_copy_label()}
						/>
					</div>
				</div>
			</div>

			<div className="rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2.5">
				<p className="island-kicker mb-1">{m.mcp_client_note_title()}</p>
				<p className="text-xs leading-6 text-(--ink-soft)">
					{m.mcp_client_note_body()}
				</p>
			</div>
		</div>
	);
}
