import {
	API_KEY_SCOPE_META,
	type ApiKeyScope,
	type ApiKeyView,
} from "@dam/contracts/auth/api-key";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
	Check,
	Copy,
	KeySquare,
	Loader2,
	Pencil,
	Plus,
	RefreshCw,
	Save,
	Trash2,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { cn } from "#/lib/utils";
import {
	createApiKeyFn,
	getApiKeysFn,
	revokeApiKeyFn,
	updateApiKeyFn,
} from "./api-key.functions";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3.5 py-2.5 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

const EXPIRY_OPTIONS = [30, 90, 180, 365] as const;

function errorMessage(cause: unknown, fallback: string): string {
	if (cause instanceof Error && cause.message) return cause.message;
	if (
		typeof cause === "object" &&
		cause !== null &&
		"message" in cause &&
		typeof cause.message === "string" &&
		cause.message
	) {
		return cause.message;
	}
	return fallback;
}

function formatDate(iso: string | null): string {
	if (!iso) return "—";
	return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

function statusLabel(status: ApiKeyView["status"]): string {
	if (status === "active") return "有效";
	if (status === "expired") return "已过期";
	return "已撤销";
}

function statusClass(status: ApiKeyView["status"]): string {
	if (status === "active") {
		return "border-emerald-400/40 bg-emerald-500/10 text-emerald-300";
	}
	if (status === "expired") {
		return "border-amber-400/40 bg-amber-500/10 text-amber-200";
	}
	return "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft)";
}

function ScopeCheckboxes({
	scopes,
	selected,
	onToggle,
}: {
	scopes: ApiKeyScope[];
	selected: ApiKeyScope[];
	onToggle: (scope: ApiKeyScope) => void;
}) {
	if (scopes.length === 0) {
		return (
			<p className="text-xs text-(--ink-soft)">当前账号暂无可授予权限。</p>
		);
	}
	return (
		<div className="grid gap-2 sm:grid-cols-2">
			{scopes.map((scope) => {
				const checked = selected.includes(scope);
				const meta = API_KEY_SCOPE_META[scope];
				return (
					<label
						key={scope}
						className={cn(
							"flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5 transition-colors",
							checked
								? "border-(--sakura)/50 bg-(--sakura)/5"
								: "border-(--line) bg-(--chip-bg)",
						)}
					>
						<input
							type="checkbox"
							checked={checked}
							onChange={() => onToggle(scope)}
							className="mt-0.5 accent-(--sakura)"
						/>
						<span className="min-w-0">
							<span className="block text-xs font-semibold text-(--ink)">
								{meta.label}
							</span>
							<span className="mt-0.5 block font-mono text-[0.64rem] text-(--sakura)">
								{scope}
							</span>
							<span className="mt-0.5 block text-[0.7rem] leading-5 text-(--ink-soft)">
								{meta.description}
							</span>
						</span>
					</label>
				);
			})}
		</div>
	);
}

export function ApiKeysPanel() {
	const queryClient = useQueryClient();
	const {
		data,
		error: queryError,
		isError,
		isFetching,
		isPending,
		refetch,
	} = useQuery({
		queryKey: ["api-keys"],
		queryFn: () => getApiKeysFn(),
	});
	const [name, setName] = useState("");
	const [expiresInDays, setExpiresInDays] = useState(90);
	const [selected, setSelected] = useState<ApiKeyScope[]>([
		"posts:read",
		"projects:read",
		"site:read",
	]);
	const [creating, setCreating] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [createdToken, setCreatedToken] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);
	const [revokingId, setRevokingId] = useState<string | null>(null);
	const [editingId, setEditingId] = useState<string | null>(null);
	const [editName, setEditName] = useState("");
	const [editScopes, setEditScopes] = useState<ApiKeyScope[]>([]);
	const [editError, setEditError] = useState<string | null>(null);
	const [savingEdit, setSavingEdit] = useState(false);

	const allowedScopes = data?.allowedScopes ?? [];
	const keys = data?.keys ?? [];
	const validSelected = selected.filter((scope) =>
		allowedScopes.includes(scope),
	);
	const editingKey = keys.find((key) => key.id === editingId) ?? null;
	const unavailableScopes = editingKey
		? editingKey.scopes.filter((scope) => !allowedScopes.includes(scope))
		: [];

	const toggleScope = (scope: ApiKeyScope) => {
		setSelected((prev) =>
			prev.includes(scope)
				? prev.filter((item) => item !== scope)
				: [...prev, scope],
		);
	};

	const startEdit = (key: ApiKeyView) => {
		setEditingId(key.id);
		setEditName(key.name);
		setEditScopes(key.scopes.filter((scope) => allowedScopes.includes(scope)));
		setEditError(null);
	};

	const cancelEdit = () => {
		setEditingId(null);
		setEditName("");
		setEditScopes([]);
		setEditError(null);
	};

	const toggleEditScope = (scope: ApiKeyScope) => {
		setEditScopes((prev) =>
			prev.includes(scope)
				? prev.filter((item) => item !== scope)
				: [...prev, scope],
		);
	};

	const handleUpdate = async (id: string) => {
		setSavingEdit(true);
		setEditError(null);
		try {
			await updateApiKeyFn({
				data: {
					id,
					name: editName.trim(),
					scopes: editScopes.filter((scope) => allowedScopes.includes(scope)),
				},
			});
			await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
			cancelEdit();
		} catch (cause) {
			setEditError(errorMessage(cause, "更新 API Key 失败"));
		} finally {
			setSavingEdit(false);
		}
	};

	const handleCreate = async () => {
		setCreating(true);
		setError(null);
		setCreatedToken(null);
		setCopied(false);
		try {
			const result = await createApiKeyFn({
				data: {
					name,
					scopes: validSelected,
					expiresInDays,
				},
			});
			setCreatedToken(result.token);
			setName("");
			await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
		} catch (cause) {
			console.error("[api-key] 创建失败：", cause);
			setError(errorMessage(cause, "创建失败"));
		} finally {
			setCreating(false);
		}
	};

	const handleRevoke = async (id: string) => {
		setRevokingId(id);
		setError(null);
		try {
			await revokeApiKeyFn({ data: { id } });
			await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
		} catch (cause) {
			setError(errorMessage(cause, "撤销失败"));
		} finally {
			setRevokingId(null);
		}
	};

	const handleCopy = async () => {
		if (!createdToken) return;
		try {
			await navigator.clipboard.writeText(createdToken);
			setCopied(true);
		} catch {
			setCopied(false);
		}
	};

	if (isPending) {
		return (
			<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
				<Loader2 className="mx-auto mb-3 animate-spin" aria-hidden="true" />
				加载中…
			</Card>
		);
	}

	if (isError) {
		return (
			<Card className="island-shell hud-corners rounded-2xl border-red-400/40 p-6 text-sm">
				<p className="font-semibold text-red-200">API Key 列表加载失败</p>
				<p className="mt-2 wrap-break-word leading-7 text-(--ink-soft)">
					{errorMessage(queryError, "服务端暂时无法读取 API Key 数据。")}
				</p>
				<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
					若持续失败，请确认服务端数据库已执行{" "}
					<code className="rounded bg-(--chip-bg) px-1.5 py-0.5 font-mono">
						pnpm db:push
					</code>{" "}
					创建 <code className="font-mono">api_keys</code> 表。
				</p>
				<Button
					type="button"
					variant="outline"
					size="sm"
					className="mt-4"
					disabled={isFetching}
					onClick={() => void refetch()}
				>
					{isFetching ? (
						<Loader2 size={14} className="animate-spin" aria-hidden="true" />
					) : (
						<RefreshCw size={14} aria-hidden="true" />
					)}
					重试
				</Button>
			</Card>
		);
	}

	return (
		<div className="space-y-6">
			{createdToken && (
				<Card className="island-shell hud-corners rounded-2xl border-(--sakura)/50 p-5 md:p-6">
					<p className="text-sm font-semibold text-(--ink)">
						新的 API Key 已创建（仅显示这一次）
					</p>
					<p className="mt-1 text-xs leading-6 text-(--ink-soft)">
						请立即保存。后续请求使用
						<code className="mx-1 rounded bg-(--chip-bg) px-1.5 py-0.5 font-mono text-[0.7rem]">
							Authorization: Bearer &lt;token&gt;
						</code>
						或
						<code className="mx-1 rounded bg-(--chip-bg) px-1.5 py-0.5 font-mono text-[0.7rem]">
							X-API-Key
						</code>
						。
					</p>
					<div className="mt-3 flex flex-wrap items-center gap-2">
						<code className="min-w-0 flex-1 break-all rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 font-mono text-xs text-(--sakura)">
							{createdToken}
						</code>
						<Button
							type="button"
							size="sm"
							variant="outline"
							onClick={handleCopy}
						>
							{copied ? (
								<Check size={14} aria-hidden="true" />
							) : (
								<Copy size={14} aria-hidden="true" />
							)}
							{copied ? "已复制" : "复制"}
						</Button>
						<Button
							type="button"
							size="sm"
							variant="ghost"
							onClick={() => setCreatedToken(null)}
						>
							关闭
						</Button>
					</div>
				</Card>
			)}

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<h2 className="display-title flex items-center gap-2 text-lg font-bold text-(--ink)">
					<KeySquare size={17} aria-hidden="true" className="text-(--sakura)" />
					创建 API Key
				</h2>
				<p className="mt-1 text-xs leading-6 text-(--ink-soft)">
					用于第三方脚本或客户端访问
					<code className="mx-1 font-mono">/api/v1</code>
					；权限不会超过当前账号已有的 MCP 授权。
				</p>
				<div className="mt-4 grid gap-4 md:grid-cols-[minmax(0,1fr)_10rem]">
					<label className="block">
						<span className="mb-1.5 block text-xs text-(--ink-soft)">名称</span>
						<input
							value={name}
							onChange={(event) => setName(event.target.value)}
							placeholder="例如：本地脚本 / CI"
							maxLength={64}
							className={inputClass}
						/>
					</label>
					<label className="block">
						<span className="mb-1.5 block text-xs text-(--ink-soft)">
							有效期
						</span>
						<select
							value={expiresInDays}
							onChange={(event) => setExpiresInDays(Number(event.target.value))}
							className={inputClass}
						>
							{EXPIRY_OPTIONS.map((days) => (
								<option key={days} value={days}>
									{days} 天
								</option>
							))}
						</select>
					</label>
				</div>

				<div className="mt-4">
					<p className="mb-2 text-xs text-(--ink-soft)">权限范围</p>
					<ScopeCheckboxes
						scopes={allowedScopes}
						selected={validSelected}
						onToggle={toggleScope}
					/>
				</div>

				{error && (
					<div className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm wrap-break-word text-red-200">
						{error}
					</div>
				)}

				<div className="mt-4 flex justify-end">
					<Button
						type="button"
						onClick={() => void handleCreate()}
						disabled={
							creating || !name.trim() || !data || validSelected.length === 0
						}
					>
						{creating ? (
							<Loader2 size={14} className="animate-spin" aria-hidden="true" />
						) : (
							<Plus size={14} aria-hidden="true" />
						)}
						创建
					</Button>
				</div>
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h2 className="display-title text-lg font-bold text-(--ink)">
						我的 API Keys
					</h2>
					<span className="font-mono text-xs text-(--ink-soft)">
						{keys.length} 个
					</span>
				</div>
				{keys.length === 0 ? (
					<p className="mt-4 text-sm text-(--ink-soft)">还没有创建 API Key。</p>
				) : (
					<div className="mt-4 space-y-3">
						{keys.map((key) => (
							<div
								key={key.id}
								className="rounded-xl border border-(--line) bg-(--chip-bg)/40 p-4"
							>
								<div className="flex flex-wrap items-start justify-between gap-3">
									<div className="min-w-0">
										<p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-(--ink)">
											{key.name}
											<Badge
												variant="outline"
												className={cn(
													"font-mono text-[0.6rem]",
													statusClass(key.status),
												)}
											>
												{statusLabel(key.status)}
											</Badge>
										</p>
										<p className="mt-1 font-mono text-xs text-(--ink-soft)">
											{key.keyPrefix}…
										</p>
										<p className="mt-2 flex flex-wrap gap-1.5">
											{key.scopes.map((scope) => (
												<span
													key={scope}
													className="rounded-md border border-(--line) bg-(--chip-bg) px-1.5 py-0.5 font-mono text-[0.62rem] text-(--ink-soft)"
												>
													{scope}
												</span>
											))}
										</p>
										<div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.64rem] text-(--ink-soft)">
											<span>创建：{formatDate(key.createdAt)}</span>
											<span>过期：{formatDate(key.expiresAt)}</span>
											<span>最近使用：{formatDate(key.lastUsedAt)}</span>
										</div>
									</div>
									{key.status === "active" && (
										<div className="flex flex-wrap items-center gap-2">
											{editingId !== key.id && (
												<Button
													type="button"
													size="sm"
													variant="outline"
													disabled={savingEdit}
													onClick={() => startEdit(key)}
												>
													<Pencil size={13} aria-hidden="true" />
													编辑
												</Button>
											)}
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
												disabled={revokingId === key.id || savingEdit}
												onClick={() => void handleRevoke(key.id)}
											>
												{revokingId === key.id ? (
													<Loader2
														size={13}
														className="animate-spin"
														aria-hidden="true"
													/>
												) : (
													<Trash2 size={13} aria-hidden="true" />
												)}
												撤销
											</Button>
										</div>
									)}
								</div>
								{editingId === key.id && (
									<div className="mt-4 space-y-3 border-t border-(--line) pt-4">
										<label className="block">
											<span className="mb-1.5 block text-xs text-(--ink-soft)">
												名称
											</span>
											<input
												value={editName}
												onChange={(event) => setEditName(event.target.value)}
												maxLength={64}
												className={inputClass}
											/>
										</label>
										<div>
											<p className="mb-2 text-xs text-(--ink-soft)">权限范围</p>
											{unavailableScopes.length > 0 && (
												<p className="mb-2 rounded-xl border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-[0.7rem] leading-5 text-amber-200">
													以下旧权限不在当前账号可授予范围，保存后将被移除：
													<span className="font-mono">
														{unavailableScopes.join(", ")}
													</span>
												</p>
											)}
											<ScopeCheckboxes
												scopes={allowedScopes}
												selected={editScopes}
												onToggle={toggleEditScope}
											/>
										</div>
										{editError && (
											<div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm wrap-break-word text-red-200">
												{editError}
											</div>
										)}
										<div className="flex justify-end gap-2">
											<Button
												type="button"
												size="sm"
												variant="ghost"
												disabled={savingEdit}
												onClick={cancelEdit}
											>
												取消
											</Button>
											<Button
												type="button"
												size="sm"
												disabled={
													savingEdit ||
													!editName.trim() ||
													editScopes.length === 0
												}
												onClick={() => void handleUpdate(key.id)}
											>
												{savingEdit ? (
													<Loader2
														size={13}
														className="animate-spin"
														aria-hidden="true"
													/>
												) : (
													<Save size={13} aria-hidden="true" />
												)}
												保存
											</Button>
										</div>
									</div>
								)}
							</div>
						))}
					</div>
				)}
			</Card>
		</div>
	);
}
