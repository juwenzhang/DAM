import {
	Check,
	KeyRound,
	Loader2,
	Plus,
	ShieldCheck,
	Trash2,
	Users,
} from "lucide-react";
import { useEffect, useState } from "react";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { CopyButton } from "#/features/projects/components/mcp/shared";
import { useLocale, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import {
	createMcpTokenFn,
	revokeMcpTokenFn,
	updateMcpUserFn,
} from "./functions";
import {
	BLOG_MCP_TOOLS,
	MCP_PERMISSION_META,
	MCP_PERMISSIONS,
	type McpPermission,
	type McpRoleName,
} from "./permissions";
import type {
	McpAccessOverview,
	McpTokenView,
	McpUserAdminView,
} from "./types";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3.5 py-2.5 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

const EXPIRY_PRESETS = [30, 60, 90, 180, 365] as const;
const MAX_TOKEN_DAYS = 366;

function formatUtc(iso: string | null): string {
	if (!iso) return "";
	return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
}

function permissionLabel(permission: McpPermission, locale: string): string {
	const meta = MCP_PERMISSION_META[permission];
	return locale === "en" ? meta.labelEn : meta.label;
}

function permissionDescription(
	permission: McpPermission,
	locale: string,
): string {
	const meta = MCP_PERMISSION_META[permission];
	return locale === "en" ? meta.descriptionEn : meta.description;
}

function statusLabel(
	status: McpTokenView["status"],
	m: ReturnType<typeof useM>,
): string {
	if (status === "active") return m.mcp_tokens_status_active();
	if (status === "expired") return m.mcp_tokens_status_expired();
	return m.mcp_tokens_status_revoked();
}

function statusBadgeClass(status: McpTokenView["status"]): string {
	if (status === "active")
		return "border-emerald-400/40 bg-emerald-500/10 text-emerald-300";
	if (status === "expired")
		return "border-amber-400/40 bg-amber-500/10 text-amber-200";
	return "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft)";
}

function PermissionChecklist({
	selected,
	available,
	onToggle,
	disabled,
	disabledKeys = [],
}: {
	selected: McpPermission[];
	available: McpPermission[];
	onToggle: (permission: McpPermission) => void;
	disabled?: boolean;
	disabledKeys?: McpPermission[];
}) {
	const locale = useLocale();
	return (
		<div className="grid gap-2 sm:grid-cols-2">
			{available.map((permission) => {
				const checked = selected.includes(permission);
				const locked = disabledKeys.includes(permission) || disabled;
				return (
					<label
						key={permission}
						className={cn(
							"flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors",
							checked
								? "border-(--sakura)/50 bg-(--sakura)/5"
								: "border-(--line) bg-(--chip-bg)",
							locked && "cursor-not-allowed opacity-70",
						)}
					>
						<input
							type="checkbox"
							checked={checked}
							disabled={locked}
							onChange={() => onToggle(permission)}
							className="mt-0.5 accent-(--sakura)"
						/>
						<span className="min-w-0">
							<span className="block text-xs font-semibold text-(--ink)">
								{permissionLabel(permission, locale)}
							</span>
							<span className="mt-0.5 block font-mono text-[0.64rem] text-(--sakura)">
								{permission}
							</span>
							<span className="mt-0.5 block text-[0.7rem] leading-5 text-(--ink-soft)">
								{permissionDescription(permission, locale)}
							</span>
						</span>
					</label>
				);
			})}
		</div>
	);
}

function OwnerUserRow({ user }: { user: McpUserAdminView }) {
	const m = useM();
	const locale = useLocale();
	const isOwner = user.role === "owner";
	const [selected, setSelected] = useState<McpPermission[]>(user.permissions);
	const [active, setActive] = useState(user.active);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const toggle = (permission: McpPermission) => {
		if (permission === "posts:read") return;
		setSelected((prev) =>
			prev.includes(permission)
				? prev.filter((item) => item !== permission)
				: [...prev, permission],
		);
	};

	const save = async () => {
		setSaving(true);
		setError(null);
		setNotice(null);
		try {
			const updated = await updateMcpUserFn({
				data: {
					id: user.id,
					permissions: selected,
					active,
				},
			});
			setSelected(updated.permissions);
			setActive(updated.active);
			setNotice(m.mcp_tokens_users_saved());
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.mcp_tokens_users_error(),
			);
		} finally {
			setSaving(false);
		}
	};

	return (
		<div className="rounded-xl border border-(--line) bg-(--chip-bg)/40 p-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="min-w-0">
					<p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-(--ink)">
						{user.name}
						<span className="font-mono text-xs font-normal text-(--ink-soft)">
							@{user.githubLogin}
						</span>
						<Badge
							variant="outline"
							className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.6rem] uppercase text-(--sakura)"
						>
							{isOwner
								? m.mcp_tokens_role_owner()
								: m.mcp_tokens_role_standard()}
						</Badge>
					</p>
					<p className="mt-1 text-[0.7rem] leading-5 text-(--ink-soft)">
						{user.email || "—"} ·{" "}
						{m.mcp_tokens_users_tokens({ count: `${user.activeTokenCount}` })}
					</p>
				</div>
				{!isOwner && (
					<label className="inline-flex items-center gap-2 text-xs text-(--ink-soft)">
						<input
							type="checkbox"
							checked={active}
							onChange={(event) => setActive(event.target.checked)}
							className="accent-(--sakura)"
						/>
						{m.mcp_tokens_users_active()}
					</label>
				)}
			</div>

			{isOwner ? (
				<p className="mt-3 text-xs text-(--sakura)">
					{m.mcp_tokens_users_owner_locked()}
				</p>
			) : (
				<>
					<div className="mt-3">
						<PermissionChecklist
							selected={selected}
							available={[...MCP_PERMISSIONS]}
							onToggle={toggle}
							disabled={saving}
							disabledKeys={["posts:read"]}
						/>
					</div>
					<div className="mt-3 flex flex-wrap items-center gap-3">
						<Button type="button" size="sm" onClick={save} disabled={saving}>
							{saving && (
								<Loader2
									size={13}
									className="animate-spin"
									aria-hidden="true"
								/>
							)}
							{m.mcp_tokens_users_save()}
						</Button>
						{notice && (
							<span className="inline-flex items-center gap-1 text-xs text-emerald-300">
								<Check size={13} aria-hidden="true" />
								{notice}
							</span>
						)}
						{error && <span className="text-xs text-red-300">{error}</span>}
					</div>
				</>
			)}
			<p className="mt-2 text-[0.66rem] text-(--ink-soft)">
				{locale === "en" ? "Registered" : "建档于"} {formatUtc(user.createdAt)}
			</p>
		</div>
	);
}

export function McpTokensPanel({
	initial,
	initialUsers,
}: {
	initial: McpAccessOverview;
	initialUsers: McpUserAdminView[] | null;
}) {
	const m = useM();
	const locale = useLocale();
	const [origin, setOrigin] = useState("");
	useEffect(() => {
		setOrigin(window.location.origin);
	}, []);
	const endpoint = origin ? `${origin}/api/blog` : "/api/blog";

	const [tokens, setTokens] = useState<McpTokenView[]>(initial.tokens);
	const [name, setName] = useState("");
	const [expiryMode, setExpiryMode] = useState<string>("90");
	const [customDays, setCustomDays] = useState("90");
	const [scopes, setScopes] = useState<McpPermission[]>(
		initial.user.permissions,
	);
	const [creating, setCreating] = useState(false);
	const [createError, setCreateError] = useState<string | null>(null);
	const [created, setCreated] = useState<{
		token: string;
		record: McpTokenView;
	} | null>(null);
	const [revokeTarget, setRevokeTarget] = useState<McpTokenView | null>(null);
	const [revoking, setRevoking] = useState(false);
	const [revokeError, setRevokeError] = useState<string | null>(null);

	const roleLabel =
		initial.user.role === "owner"
			? m.mcp_tokens_role_owner()
			: m.mcp_tokens_role_standard();

	const toggleScope = (permission: McpPermission) => {
		setScopes((prev) =>
			prev.includes(permission)
				? prev.filter((item) => item !== permission)
				: [...prev, permission],
		);
	};

	const handleCreate = async () => {
		setCreateError(null);
		const trimmedName = name.trim();
		if (!trimmedName) {
			setCreateError(m.mcp_tokens_name_required());
			return;
		}
		if (scopes.length === 0) {
			setCreateError(m.mcp_tokens_scope_required());
			return;
		}
		const days =
			expiryMode === "custom" ? Number(customDays) : Number(expiryMode);
		if (!Number.isInteger(days) || days < 1 || days > MAX_TOKEN_DAYS) {
			setCreateError(m.mcp_tokens_invalid_days());
			return;
		}
		setCreating(true);
		try {
			const result = await createMcpTokenFn({
				data: { name: trimmedName, expiresInDays: days, scopes },
			});
			setCreated(result);
			setTokens((prev) => [result.record, ...prev]);
			setName("");
		} catch (cause) {
			setCreateError(
				cause instanceof Error ? cause.message : m.mcp_tokens_create_error(),
			);
		} finally {
			setCreating(false);
		}
	};

	const handleRevoke = async () => {
		if (!revokeTarget) return;
		setRevoking(true);
		setRevokeError(null);
		try {
			await revokeMcpTokenFn({ data: { id: revokeTarget.id } });
			setTokens((prev) =>
				prev.map((token) =>
					token.id === revokeTarget.id
						? {
								...token,
								status: "revoked" as const,
								revokedAt: new Date().toISOString(),
							}
						: token,
				),
			);
			setRevokeTarget(null);
		} catch (cause) {
			setRevokeError(
				cause instanceof Error ? cause.message : m.mcp_tokens_revoke_error(),
			);
		} finally {
			setRevoking(false);
		}
	};

	const claudeSnippet = `claude mcp add --transport http dam-blog ${endpoint} --header "Authorization: Bearer dam_mcp_your_token"`;
	const jsonSnippet = JSON.stringify(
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
	);

	return (
		<div className="space-y-6">
			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div className="flex items-center gap-2">
						<span className="flex h-8 w-8 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
							<ShieldCheck size={16} aria-hidden="true" />
						</span>
						<h2 className="display-title text-lg font-bold text-(--ink)">
							{m.mcp_tokens_account_title()}
						</h2>
					</div>
					<Badge
						variant="outline"
						className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--sakura)"
					>
						{roleLabel}
					</Badge>
				</div>
				<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
					{m.mcp_tokens_account_hint()}
				</p>
				<div className="mt-3 flex flex-wrap gap-1.5">
					{initial.user.permissions.map((permission) => (
						<span
							key={permission}
							className="rounded-md border border-(--chip-line) bg-(--chip-bg) px-2 py-1 font-mono text-[0.64rem] text-(--ink-soft)"
						>
							{permission}
						</span>
					))}
				</div>
				<p className="mt-3 text-xs leading-6 text-(--ink-soft)">
					{m.mcp_tokens_idempotency_hint()}
				</p>
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<div className="flex items-center gap-2">
					<span className="flex h-8 w-8 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
						<KeyRound size={16} aria-hidden="true" />
					</span>
					<h2 className="display-title text-lg font-bold text-(--ink)">
						{m.mcp_tokens_create_title()}
					</h2>
				</div>

				<div className="mt-4 grid gap-4 md:grid-cols-2">
					<label className="block">
						<span className="island-kicker mb-2 block">
							{m.mcp_tokens_name_label()}
						</span>
						<input
							value={name}
							onChange={(event) => setName(event.target.value)}
							placeholder={m.mcp_tokens_name_placeholder()}
							maxLength={64}
							className={inputClass}
						/>
					</label>
					<label className="block">
						<span className="island-kicker mb-2 block">
							{m.mcp_tokens_expiry_label()}
						</span>
						<div className="flex flex-wrap items-center gap-2">
							<select
								value={expiryMode}
								onChange={(event) => setExpiryMode(event.target.value)}
								className={cn(inputClass, "max-w-44")}
							>
								{EXPIRY_PRESETS.map((days) => (
									<option key={days} value={String(days)}>
										{m.mcp_tokens_expiry_days({ days: `${days}` })}
									</option>
								))}
								<option value="custom">{m.mcp_tokens_expiry_custom()}</option>
							</select>
							{expiryMode === "custom" && (
								<input
									type="number"
									min={1}
									max={MAX_TOKEN_DAYS}
									value={customDays}
									onChange={(event) => setCustomDays(event.target.value)}
									placeholder={m.mcp_tokens_custom_days_placeholder()}
									className={cn(inputClass, "max-w-32")}
								/>
							)}
						</div>
					</label>
				</div>

				<div className="mt-4">
					<span className="island-kicker mb-2 block">
						{m.mcp_tokens_scopes_label()}
					</span>
					<p className="mb-2 text-xs leading-6 text-(--ink-soft)">
						{m.mcp_tokens_scopes_hint()}
					</p>
					<PermissionChecklist
						selected={scopes}
						available={initial.user.permissions}
						onToggle={toggleScope}
						disabled={creating}
					/>
				</div>

				<div className="mt-4 flex flex-wrap items-center gap-3">
					<Button type="button" onClick={handleCreate} disabled={creating}>
						{creating ? (
							<Loader2 size={15} className="animate-spin" aria-hidden="true" />
						) : (
							<Plus size={15} aria-hidden="true" />
						)}
						{creating ? m.mcp_tokens_creating() : m.mcp_tokens_create_submit()}
					</Button>
					{createError && <p className="text-xs text-red-300">{createError}</p>}
				</div>

				{created && (
					<div className="mt-4 rounded-xl border border-(--sakura)/40 bg-(--sakura)/5 p-4">
						<div className="flex flex-wrap items-center justify-between gap-2">
							<p className="text-sm font-semibold text-(--sakura)">
								{m.mcp_tokens_created_title()}
							</p>
						</div>
						<p className="mt-1 text-xs leading-6 text-(--ink-soft)">
							{m.mcp_tokens_created_hint()}
						</p>
						<div className="mt-3 flex items-center gap-2 rounded-lg border border-(--line) bg-(--chip-bg) px-3 py-2">
							<code className="min-w-0 flex-1 break-all font-mono text-xs text-(--ink)">
								{created.token}
							</code>
							<CopyButton text={created.token} label={created.record.name} />
						</div>
					</div>
				)}
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<h2 className="display-title text-lg font-bold text-(--ink)">
					{m.mcp_tokens_list_title()}
				</h2>
				{tokens.length === 0 ? (
					<p className="mt-3 text-sm text-(--ink-soft)">
						{m.mcp_tokens_list_empty()}
					</p>
				) : (
					<div className="mt-4 space-y-3">
						{tokens.map((token) => (
							<div
								key={token.id}
								className="rounded-xl border border-(--line) bg-(--chip-bg)/40 p-4"
							>
								<div className="flex flex-wrap items-start justify-between gap-3">
									<div className="min-w-0">
										<p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-(--ink)">
											{token.name}
											<Badge
												variant="outline"
												className={cn(
													"font-mono text-[0.6rem] uppercase",
													statusBadgeClass(token.status),
												)}
											>
												{statusLabel(token.status, m)}
											</Badge>
										</p>
										<p className="mt-1 font-mono text-xs text-(--ink-soft)">
											{token.tokenPrefix}
										</p>
										<p className="mt-2 text-[0.7rem] leading-5 text-(--ink-soft)">
											{m.mcp_tokens_expires_at({
												date: formatUtc(token.expiresAt),
											})}{" "}
											·{" "}
											{token.lastUsedAt
												? m.mcp_tokens_last_used({
														date: formatUtc(token.lastUsedAt),
													})
												: m.mcp_tokens_never_used()}{" "}
											·{" "}
											{m.mcp_tokens_created_at({
												date: formatUtc(token.createdAt),
											})}
										</p>
									</div>
									{token.status === "active" && (
										<Button
											type="button"
											variant="outline"
											size="sm"
											onClick={() => {
												setRevokeError(null);
												setRevokeTarget(token);
											}}
										>
											<Trash2 size={13} aria-hidden="true" />
											{m.mcp_tokens_revoke()}
										</Button>
									)}
								</div>
								<div className="mt-3 flex flex-wrap gap-1.5">
									{token.scopes.length === 0
										? initial.user.permissions.map((permission) => (
												<span
													key={permission}
													className="rounded-md border border-(--chip-line) px-2 py-0.5 font-mono text-[0.62rem] text-(--ink-soft)"
												>
													{permission}
												</span>
											))
										: token.scopes.map((permission) => (
												<span
													key={permission}
													className="rounded-md border border-(--chip-line) px-2 py-0.5 font-mono text-[0.62rem] text-(--ink-soft)"
												>
													{permission}
												</span>
											))}
								</div>
							</div>
						))}
					</div>
				)}
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<h2 className="display-title text-lg font-bold text-(--ink)">
					{m.mcp_tokens_config_title()}
				</h2>
				<div className="mt-4 space-y-3">
					<div>
						<p className="island-kicker mb-2">Endpoint</p>
						<div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
							<code className="min-w-0 flex-1 truncate font-mono text-xs text-(--sakura)">
								POST {endpoint}
							</code>
							<CopyButton text={endpoint} label="Endpoint" />
						</div>
					</div>
					<div>
						<p className="island-kicker mb-2">{m.mcp_tokens_cli_label()}</p>
						<div className="flex flex-wrap items-center gap-2 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
							<code className="min-w-0 flex-1 break-all font-mono text-xs text-(--ink-soft)">
								{claudeSnippet}
							</code>
							<CopyButton text={claudeSnippet} label="Claude Code CLI" />
						</div>
					</div>
					<div>
						<p className="island-kicker mb-2">{m.mcp_tokens_json_label()}</p>
						<div className="relative rounded-xl border border-(--line) bg-(--chip-bg) p-3">
							<pre className="overflow-x-auto pr-16 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
								{jsonSnippet}
							</pre>
							<div className="absolute top-2 right-2">
								<CopyButton text={jsonSnippet} label=".mcp.json" />
							</div>
						</div>
					</div>
					<div className="rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2.5">
						<p className="text-xs leading-6 text-(--ink-soft)">
							{m.mcp_tokens_config_note()}
						</p>
					</div>
				</div>
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<h2 className="display-title text-lg font-bold text-(--ink)">
					{m.mcp_tokens_tools_title()}
				</h2>
				<div className="mt-4 overflow-x-auto">
					<table className="w-full min-w-[36rem] border-collapse text-left text-xs">
						<thead>
							<tr className="border-b border-(--line) font-mono text-[0.64rem] uppercase tracking-[0.08em] text-(--ink-soft)">
								<th className="py-2 pr-3">{m.mcp_tokens_tools_col_tool()}</th>
								<th className="py-2 pr-3">
									{m.mcp_tokens_tools_col_permission()}
								</th>
								<th className="py-2">{m.mcp_tokens_tools_col_desc()}</th>
							</tr>
						</thead>
						<tbody>
							{BLOG_MCP_TOOLS.map((tool) => {
								const available = initial.user.permissions.includes(
									tool.permission,
								);
								return (
									<tr
										key={tool.name}
										className={cn(
											"border-b border-(--line)/60 align-top",
											!available && "opacity-55",
										)}
									>
										<td className="py-3 pr-3">
											<p className="font-mono text-[0.7rem] text-(--ink)">
												{tool.name}
											</p>
											<p className="mt-0.5 text-[0.68rem] text-(--ink-soft)">
												{locale === "en" ? tool.titleEn : tool.title}
											</p>
											{tool.supportsIdempotency && (
												<p className="mt-1 font-mono text-[0.6rem] text-(--sakura)">
													{m.mcp_tokens_tool_idempotent()}
												</p>
											)}
											{!available && (
												<p className="mt-1 text-[0.64rem] text-(--ink-soft)">
													{m.mcp_tokens_tool_unavailable()}
												</p>
											)}
										</td>
										<td className="py-3 pr-3">
											<code className="font-mono text-[0.66rem] text-(--sakura)">
												{tool.permission}
											</code>
										</td>
										<td className="py-3 leading-6 text-(--ink-soft)">
											{locale === "en" ? tool.descriptionEn : tool.description}
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			</Card>

			{initial.canManageUsers && (
				<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
					<div className="flex items-center gap-2">
						<span className="flex h-8 w-8 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
							<Users size={16} aria-hidden="true" />
						</span>
						<h2 className="display-title text-lg font-bold text-(--ink)">
							{m.mcp_tokens_users_title()}
						</h2>
					</div>
					<p className="mt-3 text-xs leading-6 text-(--ink-soft)">
						{m.mcp_tokens_users_desc()}
					</p>
					{!initialUsers || initialUsers.length === 0 ? (
						<p className="mt-4 text-sm text-(--ink-soft)">
							{m.mcp_tokens_users_empty()}
						</p>
					) : (
						<div className="mt-4 space-y-3">
							{initialUsers.map((user) => (
								<OwnerUserRow key={user.id} user={user} />
							))}
						</div>
					)}
				</Card>
			)}

			<Dialog
				open={revokeTarget !== null}
				onOpenChange={(open) => {
					if (!open) setRevokeTarget(null);
				}}
			>
				<DialogContent>
					<DialogTitle>{m.mcp_tokens_revoke_title()}</DialogTitle>
					<DialogDescription>{m.mcp_tokens_revoke_desc()}</DialogDescription>
					{revokeTarget && (
						<p className="mt-3 font-mono text-xs text-(--ink-soft)">
							{revokeTarget.name} · {revokeTarget.tokenPrefix}
						</p>
					)}
					{revokeError && (
						<p className="mt-2 text-xs text-red-300">{revokeError}</p>
					)}
					<div className="mt-5 flex flex-wrap justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={() => setRevokeTarget(null)}
							disabled={revoking}
						>
							{m.common_cancel()}
						</Button>
						<Button type="button" onClick={handleRevoke} disabled={revoking}>
							{revoking && (
								<Loader2
									size={13}
									className="animate-spin"
									aria-hidden="true"
								/>
							)}
							{revoking
								? m.mcp_tokens_revoking()
								: m.mcp_tokens_revoke_confirm()}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}

export function McpRoleBadge({ role }: { role: McpRoleName }) {
	const m = useM();
	return (
		<Badge
			variant="outline"
			className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--sakura)"
		>
			{role === "owner"
				? m.mcp_tokens_role_owner()
				: m.mcp_tokens_role_standard()}
		</Badge>
	);
}
