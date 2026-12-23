import { Check, Loader2, ShieldCheck, Users, X } from "lucide-react";
import { useState } from "react";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import {
	MCP_PERMISSION_META,
	MCP_PERMISSIONS,
	type McpPermission,
} from "#/modules/mcp/contracts/permissions";
import type {
	McpAccessRequestView,
	McpUserAdminView,
} from "#/modules/mcp/contracts/types";
import {
	createMcpAccessRequestFn,
	reviewMcpAccessRequestFn,
} from "./functions";
import { OwnerUserRow } from "./panel";

function statusLabel(
	status: McpAccessRequestView["status"],
	m: ReturnType<typeof useM>,
): string {
	if (status === "pending") return m.mcp_request_status_pending();
	if (status === "approved") return m.mcp_request_status_approved();
	if (status === "rejected") return m.mcp_request_status_rejected();
	return m.mcp_request_status_cancelled();
}

function statusClass(status: McpAccessRequestView["status"]): string {
	if (status === "pending")
		return "border-sky-400/40 bg-sky-500/10 text-sky-200";
	if (status === "approved")
		return "border-emerald-400/40 bg-emerald-500/10 text-emerald-200";
	if (status === "rejected")
		return "border-red-400/40 bg-red-500/10 text-red-200";
	return "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft)";
}

function OwnerRequestRow({
	request,
	onUpdated,
}: {
	request: McpAccessRequestView;
	onUpdated: (updated: McpAccessRequestView) => void;
}) {
	const m = useM();
	const [note, setNote] = useState("");
	const [working, setWorking] = useState<"approve" | "reject" | null>(null);
	const [error, setError] = useState<string | null>(null);

	const review = async (action: "approve" | "reject") => {
		setWorking(action);
		setError(null);
		try {
			const updated = await reviewMcpAccessRequestFn({
				data: { id: request.id, action, note: note.trim() || undefined },
			});
			onUpdated(updated as McpAccessRequestView);
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.mcp_tokens_users_error(),
			);
		} finally {
			setWorking(null);
		}
	};

	return (
		<div className="rounded-xl border border-(--line) bg-(--chip-bg)/40 p-4">
			<div className="flex flex-wrap items-center justify-between gap-2">
				<div className="min-w-0">
					<p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-(--ink)">
						{request.requester.name}
						<span className="font-mono text-xs font-normal text-(--ink-soft)">
							@{request.requester.login}
						</span>
						<Badge
							variant="outline"
							className={cn(
								"font-mono text-[0.6rem] uppercase",
								statusClass(request.status),
							)}
						>
							{statusLabel(request.status, m)}
						</Badge>
					</p>
					<p className="mt-1 text-[0.7rem] text-(--ink-soft)">
						{request.requester.email || "—"} ·{" "}
						{request.createdAt.slice(0, 16).replace("T", " ")} UTC
					</p>
				</div>
				<div className="flex flex-wrap gap-1.5">
					{request.requestedPermissions.map((permission) => (
						<span
							key={permission}
							className="rounded-md border border-(--chip-line) px-2 py-0.5 font-mono text-[0.62rem] text-(--sakura)"
						>
							{permission}
						</span>
					))}
				</div>
			</div>
			<p className="mt-2 whitespace-pre-wrap text-xs leading-6 text-(--ink-soft)">
				{request.reason}
			</p>
			{request.status === "pending" ? (
				<div className="mt-3 space-y-2">
					<input
						value={note}
						onChange={(event) => setNote(event.target.value)}
						placeholder={m.mcp_request_note_placeholder()}
						maxLength={500}
						className="w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-xs text-(--ink) outline-none focus:border-(--sakura)"
					/>
					<div className="flex flex-wrap items-center gap-2">
						<Button
							type="button"
							size="sm"
							disabled={Boolean(working)}
							onClick={() => void review("approve")}
						>
							{working === "approve" ? (
								<Loader2 className="animate-spin" aria-hidden="true" />
							) : (
								<Check aria-hidden="true" />
							)}
							{m.mcp_request_approve()}
						</Button>
						<Button
							type="button"
							size="sm"
							variant="outline"
							className="border-red-400/40 text-red-300 hover:bg-red-500/10"
							disabled={Boolean(working)}
							onClick={() => void review("reject")}
						>
							{working === "reject" ? (
								<Loader2 className="animate-spin" aria-hidden="true" />
							) : (
								<X aria-hidden="true" />
							)}
							{m.mcp_request_reject()}
						</Button>
						{error && <span className="text-xs text-red-300">{error}</span>}
					</div>
				</div>
			) : (
				request.reviewNote && (
					<p className="mt-2 text-xs text-(--ink-soft)">
						{m.mcp_request_note_label()}: {request.reviewNote}
					</p>
				)
			)}
		</div>
	);
}

export function AccessRequestPanel({
	isOwner,
	existingPermissions,
	initialRequests,
	initialOwnerRequests,
	initialUsers,
}: {
	isOwner: boolean;
	existingPermissions: McpPermission[];
	initialRequests: McpAccessRequestView[];
	initialOwnerRequests: McpAccessRequestView[] | null;
	initialUsers: McpUserAdminView[] | null;
}) {
	const m = useM();
	const [requests, setRequests] = useState(initialRequests);
	const [ownerRequests, setOwnerRequests] = useState(
		initialOwnerRequests ?? [],
	);
	const [selected, setSelected] = useState<McpPermission[]>([]);
	const [reason, setReason] = useState("");
	const [submitting, setSubmitting] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const requestable = MCP_PERMISSIONS.filter(
		(permission) =>
			permission !== "posts:read" && !existingPermissions.includes(permission),
	);
	const hasPending = requests.some((request) => request.status === "pending");

	const toggle = (permission: McpPermission) => {
		setSelected((prev) =>
			prev.includes(permission)
				? prev.filter((item) => item !== permission)
				: [...prev, permission],
		);
	};

	const submit = async () => {
		setError(null);
		if (selected.length === 0) {
			setError(m.mcp_request_error_permissions());
			return;
		}
		if (reason.trim().length < 4) {
			setError(m.mcp_request_error_reason());
			return;
		}
		setSubmitting(true);
		try {
			const created = await createMcpAccessRequestFn({
				data: { permissions: selected, reason: reason.trim() },
			});
			setRequests((prev) => [created as McpAccessRequestView, ...prev]);
			setSelected([]);
			setReason("");
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.mcp_request_error_submit(),
			);
		} finally {
			setSubmitting(false);
		}
	};

	return (
		<div className="space-y-6">
			{!isOwner && (
				<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
					<div className="flex items-center gap-2">
						<span className="flex h-8 w-8 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
							<ShieldCheck size={16} aria-hidden="true" />
						</span>
						<h2 className="display-title text-lg font-bold text-(--ink)">
							{m.mcp_request_title()}
						</h2>
					</div>
					<p className="mt-3 text-xs leading-6 text-(--ink-soft)">
						{m.mcp_request_desc()}
					</p>
					{hasPending ? (
						<p className="mt-3 rounded-lg border border-sky-400/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-200">
							{m.mcp_request_pending_notice()}
						</p>
					) : (
						<>
							<div className="mt-4">
								<p className="island-kicker mb-2">
									{m.mcp_request_permissions_label()}
								</p>
								<div className="grid gap-2 sm:grid-cols-2">
									{requestable.map((permission) => {
										const meta = MCP_PERMISSION_META[permission];
										const checked = selected.includes(permission);
										return (
											<label
												key={permission}
												className={cn(
													"flex cursor-pointer items-start gap-2.5 rounded-xl border px-3 py-2.5",
													checked
														? "border-(--sakura)/50 bg-(--sakura)/5"
														: "border-(--line) bg-(--chip-bg)",
												)}
											>
												<input
													type="checkbox"
													checked={checked}
													onChange={() => toggle(permission)}
													className="mt-0.5 accent-(--sakura)"
												/>
												<span>
													<span className="block text-xs font-semibold text-(--ink)">
														{meta.label}
													</span>
													<span className="mt-0.5 block font-mono text-[0.64rem] text-(--sakura)">
														{permission}
													</span>
													<span className="mt-0.5 block text-[0.7rem] leading-5 text-(--ink-soft)">
														{meta.description}
													</span>
												</span>
											</label>
										);
									})}
								</div>
							</div>
							<label className="mt-4 block">
								<span className="island-kicker mb-2 block">
									{m.mcp_request_reason_label()}
								</span>
								<textarea
									value={reason}
									onChange={(event) => setReason(event.target.value)}
									rows={3}
									maxLength={500}
									placeholder={m.mcp_request_reason_placeholder()}
									className="w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none focus:border-(--sakura)"
								/>
							</label>
							<div className="mt-3 flex flex-wrap items-center gap-3">
								<Button
									type="button"
									size="sm"
									disabled={submitting}
									onClick={() => void submit()}
								>
									{submitting && (
										<Loader2 className="animate-spin" aria-hidden="true" />
									)}
									{m.mcp_request_submit()}
								</Button>
								{error && <span className="text-xs text-red-300">{error}</span>}
							</div>
						</>
					)}
				</Card>
			)}

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<h2 className="display-title text-lg font-bold text-(--ink)">
					{m.mcp_request_status_title()}
				</h2>
				{requests.length === 0 ? (
					<p className="mt-3 text-sm text-(--ink-soft)">
						{m.mcp_request_empty()}
					</p>
				) : (
					<div className="mt-4 space-y-2">
						{requests.map((request) => (
							<div
								key={request.id}
								className="rounded-xl border border-(--line) bg-(--chip-bg)/40 p-3 text-xs"
							>
								<div className="flex flex-wrap items-center justify-between gap-2">
									<span className="flex flex-wrap items-center gap-1.5">
										{request.requestedPermissions.map((permission) => (
											<span
												key={permission}
												className="rounded-md border border-(--chip-line) px-2 py-0.5 font-mono text-[0.62rem] text-(--sakura)"
											>
												{permission}
											</span>
										))}
									</span>
									<Badge
										variant="outline"
										className={cn(
											"font-mono text-[0.6rem] uppercase",
											statusClass(request.status),
										)}
									>
										{statusLabel(request.status, m)}
									</Badge>
								</div>
								<p className="mt-2 whitespace-pre-wrap leading-6 text-(--ink-soft)">
									{request.reason}
								</p>
								{request.reviewNote && (
									<p className="mt-1 text-(--ink-soft)">
										{m.mcp_request_note_label()}: {request.reviewNote}
									</p>
								)}
							</div>
						))}
					</div>
				)}
			</Card>

			{isOwner && (
				<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
					<h2 className="display-title text-lg font-bold text-(--ink)">
						{m.mcp_request_owner_title()}
					</h2>
					<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
						{m.mcp_request_owner_desc()}
					</p>
					{ownerRequests.length === 0 ? (
						<p className="mt-4 text-sm text-(--ink-soft)">
							{m.mcp_request_owner_empty()}
						</p>
					) : (
						<div className="mt-4 space-y-3">
							{ownerRequests.map((request) => (
								<OwnerRequestRow
									key={request.id}
									request={request}
									onUpdated={(updated) =>
										setOwnerRequests((prev) =>
											prev.map((item) =>
												item.id === updated.id ? updated : item,
											),
										)
									}
								/>
							))}
						</div>
					)}
				</Card>
			)}
			{isOwner && (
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
		</div>
	);
}
