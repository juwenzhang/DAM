import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { KeyRound, Terminal } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { useM } from "#/lib/locale";
import { MCP_PERMISSIONS } from "#/modules/mcp/contracts/permissions";
import { CopyButton } from "#/modules/mcp/web/components/shared";
import { getMcpViewerCapabilitiesFn } from "./functions";

interface PromptItem {
	key: string;
	label: string;
	description: string;
	permission: string;
	text: string;
}

/**
 * 文章卡片 / 详情页的 MCP 引导与提示词弹窗：
 * - 引导配置 MCP（申请令牌、CLI / .mcp.json 示例）
 * - 按当前账号权限展示可复制的文章操作提示词（查 / 增 / 改 / 发布 / 删）
 */
export function McpArticleHint({
	slug,
	title,
	variant = "detail",
}: {
	slug: string;
	title: string;
	variant?: "card" | "detail";
}) {
	const m = useM();
	const [open, setOpen] = useState(false);
	const [origin, setOrigin] = useState("");

	useEffect(() => {
		setOrigin(window.location.origin);
	}, []);

	const { data: capabilities, isPending } = useQuery({
		queryKey: ["mcp-viewer-capabilities"],
		queryFn: () => getMcpViewerCapabilitiesFn(),
		enabled: open,
		staleTime: 60_000,
		refetchOnWindowFocus: false,
	});

	const endpoint = origin ? `${origin}/api/blog` : "/api/blog";
	const tokenPlaceholder = "dam_mcp_your_token";
	const cliSnippet = `claude mcp add --transport http dam-blog ${endpoint} --header "Authorization: Bearer ${tokenPlaceholder}"`;
	const jsonSnippet = JSON.stringify(
		{
			mcpServers: {
				"dam-blog": {
					type: "http",
					url: endpoint,
					headers: {
						Authorization: `Bearer ${tokenPlaceholder}`,
					},
				},
			},
		},
		null,
		2,
	);

	const permissions = capabilities?.permissions ?? [];
	const canWrite = permissions.includes("posts:write");
	const canPublish = permissions.includes("posts:publish");
	const canDelete = permissions.includes("posts:delete");
	const hasAllPermissions = MCP_PERMISSIONS.every((permission) =>
		permissions.includes(permission),
	);

	const prompts: PromptItem[] = [
		{
			key: "read",
			label: m.blog_mcp_prompt_read_label(),
			description: m.blog_mcp_prompt_read_desc(),
			permission: "posts:read",
			text: m.blog_mcp_prompt_read_text({ title, slug }),
		},
		{
			key: "search",
			label: m.blog_mcp_prompt_search_label(),
			description: m.blog_mcp_prompt_search_desc(),
			permission: "posts:read",
			text: m.blog_mcp_prompt_search_text({ title, slug }),
		},
	];
	if (canWrite) {
		prompts.push(
			{
				key: "create",
				label: m.blog_mcp_prompt_create_label(),
				description: m.blog_mcp_prompt_create_desc(),
				permission: "posts:write",
				text: m.blog_mcp_prompt_create_text({ slug }),
			},
			{
				key: "update",
				label: m.blog_mcp_prompt_update_label(),
				description: m.blog_mcp_prompt_update_desc(),
				permission: "posts:write",
				text: m.blog_mcp_prompt_update_text({ slug }),
			},
		);
	}
	if (canPublish) {
		prompts.push({
			key: "publish",
			label: m.blog_mcp_prompt_publish_label(),
			description: m.blog_mcp_prompt_publish_desc(),
			permission: "posts:publish",
			text: m.blog_mcp_prompt_publish_text({ slug }),
		});
	}
	if (canDelete) {
		prompts.push({
			key: "delete",
			label: m.blog_mcp_prompt_delete_label(),
			description: m.blog_mcp_prompt_delete_desc(),
			permission: "posts:delete",
			text: m.blog_mcp_prompt_delete_text({ slug }),
		});
	}

	let permissionNotice: string | null = null;
	if (open) {
		if (isPending) {
			permissionNotice = m.blog_mcp_permission_loading();
		} else if (!capabilities?.signedIn) {
			permissionNotice = m.blog_mcp_permission_guest();
		} else if (hasAllPermissions) {
			permissionNotice = m.blog_mcp_permission_all();
		} else if (!canWrite && !canPublish && !canDelete) {
			permissionNotice = m.blog_mcp_permission_readonly();
		} else {
			permissionNotice = m.blog_mcp_permission_partial({
				permissions: permissions.join(", "),
			});
		}
	}

	const trigger =
		variant === "card" ? (
			<div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--line)/60 px-5 py-3 md:px-6">
				<span className="text-[0.68rem] leading-5 text-(--ink-soft)">
					{m.blog_mcp_hint_card_hint()}
				</span>
				<Button
					type="button"
					size="xs"
					variant="outline"
					onClick={() => setOpen(true)}
				>
					<Terminal size={13} aria-hidden="true" />
					{m.blog_mcp_hint_button()}
				</Button>
			</div>
		) : (
			<Button
				type="button"
				size="xs"
				variant="outline"
				onClick={() => setOpen(true)}
			>
				<Terminal size={13} aria-hidden="true" />
				{m.blog_mcp_hint_button()}
			</Button>
		);

	return (
		<>
			{trigger}
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent className="max-h-[86vh] w-[min(94vw,46rem)] overflow-y-auto">
					<DialogTitle>{m.blog_mcp_dialog_title()}</DialogTitle>
					<DialogDescription className="mt-1.5 leading-6">
						{m.blog_mcp_dialog_desc()}
					</DialogDescription>

					<div className="mt-4 space-y-5">
						<section>
							<div className="flex flex-wrap items-center justify-between gap-2">
								<h3 className="island-kicker !mb-0">
									{m.blog_mcp_config_title()}
								</h3>
								<Button asChild size="xs" variant="outline">
									<Link
										to="/account/mcp/tokens"
										preload="intent"
										onClick={() => setOpen(false)}
									>
										<KeyRound size={13} aria-hidden="true" />
										{m.blog_mcp_config_token_cta()}
									</Link>
								</Button>
							</div>
							<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
								{m.blog_mcp_config_desc()}
							</p>
							<div className="mt-3 space-y-2">
								<div>
									<p className="island-kicker mb-1.5">
										{m.blog_mcp_config_cli_label()}
									</p>
									<div className="flex items-start gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
										<code className="min-w-0 flex-1 break-all font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
											{cliSnippet}
										</code>
										<CopyButton
											text={cliSnippet}
											label={m.blog_mcp_config_cli_label()}
										/>
									</div>
								</div>
								<div>
									<p className="island-kicker mb-1.5">
										{m.blog_mcp_config_json_label()}
									</p>
									<div className="flex items-start gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
										<pre className="min-w-0 flex-1 overflow-x-auto font-mono text-[0.66rem] leading-5 text-(--ink-soft)">
											{jsonSnippet}
										</pre>
										<CopyButton
											text={jsonSnippet}
											label={m.blog_mcp_config_json_label()}
										/>
									</div>
								</div>
							</div>
						</section>

						<section>
							<h3 className="island-kicker !mb-0">
								{m.blog_mcp_prompt_title()}
							</h3>
							<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
								{m.blog_mcp_prompt_desc({ slug })}
							</p>
							{permissionNotice && (
								<p className="mt-2 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-3 py-2 text-[0.68rem] leading-5 text-(--ink-soft)">
									{permissionNotice}
								</p>
							)}
							<div className="mt-3 space-y-2.5">
								{prompts.map((prompt) => (
									<div
										key={prompt.key}
										className="rounded-xl border border-(--line) bg-(--chip-bg) p-3"
									>
										<div className="flex items-start justify-between gap-3">
											<div className="min-w-0">
												<p className="text-xs font-semibold text-(--ink)">
													{prompt.label}
												</p>
												<p className="mt-0.5 text-[0.68rem] leading-5 text-(--ink-soft)">
													{prompt.description}
													<span className="ml-1.5 font-mono text-[0.6rem] text-(--sakura)">
														{m.blog_mcp_prompt_requires({
															permission: prompt.permission,
														})}
													</span>
												</p>
											</div>
											<CopyButton text={prompt.text} label={prompt.label} />
										</div>
										<pre className="mt-2 whitespace-pre-wrap break-words font-sans text-[0.72rem] leading-6 text-(--ink-soft)">
											{prompt.text}
										</pre>
									</div>
								))}
							</div>
						</section>
					</div>
				</DialogContent>
			</Dialog>
		</>
	);
}
