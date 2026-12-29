import type {
	KnowledgeWorkbenchOverview,
	RagModelRole,
	RagWorkspaceSummary,
} from "@dam/contracts/knowledge/knowledge";
import { Link } from "@tanstack/react-router";
import {
	AlertCircle,
	ArrowLeft,
	BookOpen,
	CheckCircle2,
	Gauge,
	Loader2,
	MessageSquare,
	Pencil,
	Plus,
	Settings,
	Trash2,
	Upload,
	X,
} from "lucide-react";
import {
	type FormEvent,
	useCallback,
	useEffect,
	useMemo,
	useState,
} from "react";
import { useM } from "#/lib/locale";
import {
	createWorkspaceFn,
	deleteWorkspaceFn,
	getKnowledgeWorkbenchOverviewFn,
	updateWorkspaceFn,
} from "../functions";
import { AnalyticsPanel } from "./analytics-panel";
import { BuildPanel } from "./build-panel";
import { ChatPanel } from "./chat-panel";
import { ConfigPanel } from "./config-panel";
import {
	errorMessage,
	wbGhostButtonClass,
	wbInputClass,
	wbPrimaryButtonClass,
} from "./shared";

type TabId = "chat" | "build" | "config" | "analytics";

function roleName(m: ReturnType<typeof useM>, role: RagModelRole): string {
	switch (role) {
		case "chat":
			return m.rag_wb_config_role_chat();
		case "embedding":
			return m.rag_wb_config_role_embedding();
		case "rerank":
			return m.rag_wb_config_role_rerank();
		case "judge":
			return m.rag_wb_config_role_judge();
		case "queryRewrite":
			return m.rag_wb_config_role_queryRewrite();
		case "vision":
			return m.rag_wb_config_role_vision();
		case "video":
			return m.rag_wb_config_role_video();
		case "audio":
			return m.rag_wb_config_role_audio();
	}
}

export function RagWorkbench({
	initialOverview,
}: {
	initialOverview: KnowledgeWorkbenchOverview;
}) {
	const m = useM();
	const [overview, setOverview] =
		useState<KnowledgeWorkbenchOverview>(initialOverview);
	const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(
		initialOverview.defaultWorkspaceId,
	);
	const [tab, setTab] = useState<TabId>("chat");
	const [dialog, setDialog] = useState<"create" | "rename" | null>(null);
	const [nameInput, setNameInput] = useState("");
	const [workspaceBusy, setWorkspaceBusy] = useState(false);
	const [actionError, setActionError] = useState<string | null>(null);

	const refreshOverview = useCallback(async () => {
		const next = await getKnowledgeWorkbenchOverviewFn();
		setOverview(next);
		return next;
	}, []);

	useEffect(() => {
		if (!overview.signedIn) return;
		if (
			!activeWorkspaceId ||
			!overview.workspaces.some((item) => item.id === activeWorkspaceId)
		) {
			setActiveWorkspaceId(
				overview.defaultWorkspaceId ?? overview.workspaces[0]?.id ?? null,
			);
		}
	}, [overview, activeWorkspaceId]);

	const activeWorkspace = useMemo<RagWorkspaceSummary | null>(() => {
		if (!activeWorkspaceId) return null;
		return (
			overview.workspaces.find((item) => item.id === activeWorkspaceId) ??
			overview.workspaces[0] ??
			null
		);
	}, [overview.workspaces, activeWorkspaceId]);

	const openDialog = (kind: "create" | "rename") => {
		setActionError(null);
		setDialog(kind);
		setNameInput(kind === "rename" ? (activeWorkspace?.name ?? "") : "");
	};

	const submitDialog = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (workspaceBusy || !dialog) return;
		setWorkspaceBusy(true);
		setActionError(null);
		try {
			if (dialog === "create") {
				const created = await createWorkspaceFn({
					data: { name: nameInput.trim() || undefined },
				});
				await refreshOverview();
				setActiveWorkspaceId(created.id);
			} else if (activeWorkspace) {
				await updateWorkspaceFn({
					data: { workspaceId: activeWorkspace.id, name: nameInput },
				});
				await refreshOverview();
			}
			setDialog(null);
		} catch (error) {
			setActionError(errorMessage(error, m.rag_error_generic()));
		} finally {
			setWorkspaceBusy(false);
		}
	};

	const removeWorkspace = async () => {
		if (!activeWorkspace || workspaceBusy) return;
		if (!window.confirm(m.rag_wb_workspace_delete_confirm())) return;
		setWorkspaceBusy(true);
		setActionError(null);
		try {
			const result = await deleteWorkspaceFn({
				data: { workspaceId: activeWorkspace.id },
			});
			if (!result.ok) {
				setActionError(result.error ?? m.rag_error_generic());
				return;
			}
			const next = await refreshOverview();
			setActiveWorkspaceId(
				next.defaultWorkspaceId ?? next.workspaces[0]?.id ?? null,
			);
		} catch (error) {
			setActionError(errorMessage(error, m.rag_error_generic()));
		} finally {
			setWorkspaceBusy(false);
		}
	};

	if (!overview.signedIn) {
		return (
			<div className="flex h-dvh w-full items-center justify-center bg-(--void) px-4">
				<section className="island-shell hud-corners w-full max-w-lg rounded-2xl p-8 text-center">
					<Link
						to="/tools"
						className="inline-flex items-center gap-1.5 font-mono text-[0.68rem] text-(--ink-soft) no-underline hover:text-(--ink)"
					>
						<ArrowLeft size={13} aria-hidden="true" />
						{m.rag_wb_back_tools()}
					</Link>
					<BookOpen
						className="mx-auto mt-6 text-(--sakura)"
						size={30}
						aria-hidden="true"
					/>
					<h1 className="display-title mt-4 text-2xl font-bold text-(--ink)">
						{m.rag_sign_in_title()}
					</h1>
					<p className="mx-auto mt-2 max-w-md text-sm leading-7 text-(--ink-soft)">
						{m.rag_sign_in_desc()}
					</p>
					<Link
						to="/sign-in"
						search={{ redirect: "/tools/rag" }}
						className={`${wbPrimaryButtonClass} mt-6 no-underline`}
					>
						{m.rag_sign_in_cta()}
					</Link>
				</section>
			</div>
		);
	}

	const navItems: Array<{
		id: TabId;
		icon: typeof MessageSquare;
		label: string;
		desc: string;
	}> = [
		{
			id: "chat",
			icon: MessageSquare,
			label: m.rag_wb_nav_chat(),
			desc: m.rag_wb_nav_chat_desc(),
		},
		{
			id: "build",
			icon: Upload,
			label: m.rag_wb_nav_build(),
			desc: m.rag_wb_nav_build_desc(),
		},
		{
			id: "config",
			icon: Settings,
			label: m.rag_wb_nav_config(),
			desc: m.rag_wb_nav_config_desc(),
		},
		{
			id: "analytics",
			icon: Gauge,
			label: m.rag_wb_nav_analytics(),
			desc: m.rag_wb_nav_analytics_desc(),
		},
	];

	return (
		<div className="flex h-dvh w-full flex-col overflow-hidden bg-(--void) text-(--ink) md:flex-row">
			<aside className="flex w-full shrink-0 flex-col gap-4 overflow-y-auto border-b border-(--chip-line) bg-(--surface)/60 p-4 md:h-full md:w-64 md:border-r md:border-b-0">
				<div className="flex items-center justify-between gap-2">
					<Link
						to="/tools"
						className="inline-flex items-center gap-1.5 font-mono text-[0.66rem] text-(--ink-soft) no-underline hover:text-(--ink)"
					>
						<ArrowLeft size={13} aria-hidden="true" />
						{m.rag_wb_back_tools()}
					</Link>
					<span className="font-mono text-[0.6rem] tracking-[0.18em] text-(--ink-soft)/70">
						RAG
					</span>
				</div>
				<div className="flex items-start gap-2.5">
					<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
						<BookOpen size={18} aria-hidden="true" />
					</span>
					<div className="min-w-0">
						<h1 className="display-title text-sm font-bold text-(--ink)">
							{m.rag_wb_title()}
						</h1>
						<p className="mt-0.5 text-[0.66rem] leading-4 text-(--ink-soft)">
							{m.rag_wb_subtitle()}
						</p>
					</div>
				</div>

				<section className="rounded-xl border border-(--chip-line) bg-(--chip-bg) p-3">
					<div className="flex items-center justify-between gap-2">
						<label
							htmlFor="rag-workspace-select"
							className="text-[0.66rem] font-medium uppercase tracking-[0.12em] text-(--ink-soft)"
						>
							{m.rag_wb_workspace_label()}
						</label>
						<span className="flex items-center gap-1">
							<button
								type="button"
								className={wbGhostButtonClass}
								aria-label={m.rag_wb_workspace_new()}
								title={m.rag_wb_workspace_new()}
								onClick={() => openDialog("create")}
							>
								<Plus size={13} aria-hidden="true" />
							</button>
							{activeWorkspace && (
								<>
									<button
										type="button"
										className={wbGhostButtonClass}
										aria-label={m.rag_wb_workspace_rename()}
										title={m.rag_wb_workspace_rename()}
										onClick={() => openDialog("rename")}
									>
										<Pencil size={13} aria-hidden="true" />
									</button>
									<button
										type="button"
										className={wbGhostButtonClass}
										aria-label={m.rag_wb_workspace_delete()}
										title={m.rag_wb_workspace_delete()}
										disabled={workspaceBusy}
										onClick={() => void removeWorkspace()}
									>
										<Trash2 size={13} aria-hidden="true" />
									</button>
								</>
							)}
						</span>
					</div>
					<select
						id="rag-workspace-select"
						value={activeWorkspace?.id ?? ""}
						onChange={(event) => setActiveWorkspaceId(event.target.value)}
						className={`${wbInputClass} mt-2 text-xs`}
					>
						{overview.workspaces.map((workspace) => (
							<option key={workspace.id} value={workspace.id}>
								{workspace.name}
							</option>
						))}
					</select>
					{dialog && (
						<form className="mt-2 space-y-2" onSubmit={submitDialog}>
							<input
								value={nameInput}
								onChange={(event) => setNameInput(event.target.value)}
								maxLength={40}
								placeholder={m.rag_wb_workspace_name_placeholder()}
								className={`${wbInputClass} text-xs`}
							/>
							<div className="flex items-center gap-1.5">
								<button
									type="submit"
									disabled={workspaceBusy}
									className={wbPrimaryButtonClass}
								>
									{workspaceBusy && (
										<Loader2
											className="animate-spin"
											size={12}
											aria-hidden="true"
										/>
									)}
									{dialog === "create"
										? m.rag_wb_workspace_create()
										: m.rag_wb_workspace_save()}
								</button>
								<button
									type="button"
									className={wbGhostButtonClass}
									onClick={() => setDialog(null)}
								>
									<X size={12} aria-hidden="true" />
									{m.rag_wb_workspace_cancel()}
								</button>
							</div>
						</form>
					)}
				</section>

				<nav className="flex flex-col gap-1.5" aria-label={m.rag_wb_title()}>
					{navItems.map((item) => {
						const Icon = item.icon;
						const active = tab === item.id;
						return (
							<button
								key={item.id}
								type="button"
								onClick={() => setTab(item.id)}
								aria-current={active ? "page" : undefined}
								className={`flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-left transition ${
									active
										? "border-(--sakura)/50 bg-(--sakura)/12 text-(--ink)"
										: "border-transparent text-(--ink-soft) hover:border-(--chip-line) hover:bg-(--chip-bg) hover:text-(--ink)"
								}`}
							>
								<Icon
									size={16}
									aria-hidden="true"
									className="mt-0.5 shrink-0 text-(--sakura)"
								/>
								<span className="min-w-0">
									<span className="block text-xs font-medium">
										{item.label}
									</span>
									<span className="mt-0.5 block text-[0.64rem] leading-4 opacity-80">
										{item.desc}
									</span>
								</span>
							</button>
						);
					})}
				</nav>

				<div className="mt-auto space-y-2">
					{actionError && (
						<p className="flex items-start gap-1.5 text-[0.68rem] leading-5 text-(--sakura-deep)">
							<AlertCircle
								size={13}
								className="mt-0.5 shrink-0"
								aria-hidden="true"
							/>
							<span>{actionError}</span>
						</p>
					)}
					{activeWorkspace && (
						<div className="rounded-xl border border-(--chip-line) bg-(--chip-bg) p-3">
							{activeWorkspace.config.ready ? (
								<p className="flex items-center gap-1.5 text-[0.68rem] text-(--ink)">
									<CheckCircle2
										size={13}
										aria-hidden="true"
										className="text-(--sakura)"
									/>
									{m.rag_wb_ready()}
								</p>
							) : (
								<>
									<p className="flex items-start gap-1.5 text-[0.68rem] leading-5 text-(--ink-soft)">
										<AlertCircle
											size={13}
											aria-hidden="true"
											className="mt-0.5 shrink-0 text-(--sakura)"
										/>
										<span>
											{m.rag_wb_missing_roles({
												roles: activeWorkspace.config.missingRoles
													.map((role) => roleName(m, role))
													.join("、"),
											})}
										</span>
									</p>
									<button
										type="button"
										className={`${wbPrimaryButtonClass} mt-2 w-full`}
										onClick={() => setTab("config")}
									>
										{m.rag_wb_go_config()}
									</button>
								</>
							)}
						</div>
					)}
				</div>
			</aside>

			<main className="min-h-0 flex-1 overflow-hidden">
				{!activeWorkspace ? (
					<div className="flex h-full items-center justify-center gap-2 text-sm text-(--ink-soft)">
						<Loader2 className="animate-spin" size={16} aria-hidden="true" />
						{m.rag_wb_loading()}
					</div>
				) : tab === "chat" ? (
					<ChatPanel
						key={`chat-${activeWorkspace.id}`}
						workspace={activeWorkspace}
						onOpenConfig={() => setTab("config")}
					/>
				) : tab === "build" ? (
					<BuildPanel
						key={`build-${activeWorkspace.id}`}
						workspace={activeWorkspace}
						canReindex={overview.canReindex}
						platform={overview.platform}
						onOpenConfig={() => setTab("config")}
						onOverviewChanged={() => void refreshOverview()}
					/>
				) : tab === "config" ? (
					<ConfigPanel
						key={`config-${activeWorkspace.id}`}
						workspace={activeWorkspace}
						onConfigChanged={(view) => {
							setOverview((current) => ({
								...current,
								workspaces: current.workspaces.map((item) =>
									item.id === activeWorkspace.id
										? { ...item, config: view }
										: item,
								),
							}));
						}}
					/>
				) : (
					<AnalyticsPanel
						key={`analytics-${activeWorkspace.id}`}
						workspaceId={activeWorkspace.id}
					/>
				)}
			</main>
		</div>
	);
}
