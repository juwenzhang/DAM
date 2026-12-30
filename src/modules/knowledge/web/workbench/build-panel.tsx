import type {
	KnowledgeDocumentSummary,
	RagWorkspaceDetail,
	RagWorkspaceSummary,
} from "@dam/contracts/knowledge/knowledge";
import { KNOWLEDGE_MAX_UPLOAD_BYTES } from "@dam/contracts/knowledge/knowledge";
import {
	AlertCircle,
	CheckCircle2,
	FileText,
	Loader2,
	RefreshCw,
	Trash2,
	Upload,
} from "lucide-react";
import {
	type ChangeEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useM } from "#/lib/locale";
import {
	deleteKnowledgeDocumentFn,
	getWorkspaceDetailFn,
	reindexPlatformKnowledgeFn,
	uploadKnowledgeDocumentFn,
} from "../functions";
import {
	errorMessage,
	wbCardClass,
	wbDangerButtonClass,
	wbGhostButtonClass,
	wbInputClass,
	wbPrimaryButtonClass,
} from "./shared";

function readFileAsBase64(file: File): Promise<string> {
	return new Promise((resolve, reject) => {
		const reader = new FileReader();
		reader.onerror = () => reject(new Error("读取文件失败"));
		reader.onload = () => resolve(String(reader.result ?? ""));
		reader.readAsDataURL(file);
	});
}

export function BuildPanel({
	workspace,
	canReindex,
	platform,
	onOpenConfig,
	onOverviewChanged,
}: {
	workspace: RagWorkspaceSummary;
	canReindex: boolean;
	platform: { documentCount: number; chunkCount: number } | null;
	onOpenConfig: () => void;
	onOverviewChanged: () => Promise<void> | void;
}) {
	const m = useM();
	const [detail, setDetail] = useState<RagWorkspaceDetail | null>(null);
	const [detailLoading, setDetailLoading] = useState(true);
	const [uploadTitle, setUploadTitle] = useState("");
	const [uploading, setUploading] = useState(false);
	const [uploadMessage, setUploadMessage] = useState<string | null>(null);
	const [uploadError, setUploadError] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);
	const [reindexing, setReindexing] = useState(false);
	const fileInputRef = useRef<HTMLInputElement | null>(null);

	const loadDetail = useCallback(async () => {
		setDetailLoading(true);
		try {
			const next = await getWorkspaceDetailFn({
				data: { workspaceId: workspace.id },
			});
			setDetail(next);
		} catch (error) {
			setActionError(errorMessage(error, m.rag_error_generic()));
		} finally {
			setDetailLoading(false);
		}
	}, [workspace.id, m]);

	useEffect(() => {
		void loadDetail();
	}, [loadDetail]);

	const embeddingReady = Boolean(workspace.config.models.embedding?.configured);
	const capabilityRoles = [
		{
			label: m.rag_wb_build_cap_vision(),
			configured: Boolean(workspace.config.models.vision?.configured),
		},
		{
			label: m.rag_wb_build_cap_video(),
			configured: Boolean(workspace.config.models.video?.configured),
		},
		{
			label: m.rag_wb_build_cap_audio(),
			configured: Boolean(workspace.config.models.audio?.configured),
		},
	];

	const onUploadChange = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		setUploadError(null);
		setUploadMessage(null);
		setActionError(null);
		if (file.size > KNOWLEDGE_MAX_UPLOAD_BYTES) {
			setUploadError(m.rag_upload_too_large());
			return;
		}
		setUploading(true);
		try {
			const contentBase64 = await readFileAsBase64(file);
			const result = await uploadKnowledgeDocumentFn({
				data: {
					workspaceId: workspace.id,
					fileName: file.name,
					mimeType: file.type || undefined,
					contentBase64,
					title: uploadTitle.trim() || undefined,
				},
			});
			if (!result.ok) {
				setUploadError(result.error ?? m.rag_upload_failed());
				return;
			}
			setUploadTitle("");
			setUploadMessage(m.rag_upload_success());
			await loadDetail();
			await onOverviewChanged();
		} catch (error) {
			setUploadError(errorMessage(error, m.rag_upload_failed()));
		} finally {
			setUploading(false);
		}
	};

	const onDelete = async (documentId: string) => {
		if (!window.confirm(m.rag_wb_build_delete_confirm())) return;
		setActionError(null);
		try {
			const result = await deleteKnowledgeDocumentFn({
				data: { documentId },
			});
			if (!result.ok) {
				setActionError(result.error ?? m.rag_error_generic());
				return;
			}
			await loadDetail();
			await onOverviewChanged();
		} catch (error) {
			setActionError(errorMessage(error, m.rag_error_generic()));
		}
	};

	const onReindex = async () => {
		if (reindexing) return;
		setReindexing(true);
		setActionError(null);
		try {
			const result = await reindexPlatformKnowledgeFn();
			if (!result.ok) {
				setActionError(result.error ?? m.rag_reindex_failed());
			}
			await onOverviewChanged();
		} catch (error) {
			setActionError(errorMessage(error, m.rag_reindex_failed()));
		} finally {
			setReindexing(false);
		}
	};

	const documentStatusLabel = (document: KnowledgeDocumentSummary) => {
		if (document.status === "ready") return m.rag_doc_status_ready();
		if (document.status === "failed") return m.rag_doc_status_failed();
		return m.rag_doc_status_pending();
	};

	const documents = detail?.documents ?? [];
	const chunkCount = detail?.workspace.chunkCount ?? 0;

	return (
		<div className="h-full overflow-y-auto p-4 md:p-6">
			<div className="mx-auto max-w-5xl space-y-5">
				<header>
					<h2 className="display-title text-xl font-bold text-(--ink)">
						{m.rag_wb_build_title()}
					</h2>
					<p className="mt-1 max-w-2xl text-xs leading-6 text-(--ink-soft)">
						{m.rag_wb_build_desc()}
					</p>
				</header>

				<section className={`${wbCardClass} p-4`}>
					<div className="flex flex-wrap items-center justify-between gap-2">
						<p className="text-[0.7rem] font-medium uppercase tracking-[0.1em] text-(--ink-soft)">
							{m.rag_wb_build_model_caps()}
						</p>
						{!embeddingReady && (
							<button
								type="button"
								className={wbGhostButtonClass}
								onClick={onOpenConfig}
							>
								{m.rag_wb_go_config()}
							</button>
						)}
					</div>
					<div className="mt-3 flex flex-wrap gap-2">
						{capabilityRoles.map((role) => (
							<span
								key={role.label}
								className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.68rem] ${
									role.configured
										? "border-(--sakura)/40 bg-(--sakura)/10 text-(--ink)"
										: "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft)"
								}`}
							>
								{role.configured ? (
									<CheckCircle2 size={12} aria-hidden="true" />
								) : (
									<AlertCircle size={12} aria-hidden="true" />
								)}
								{role.label} ·{" "}
								{role.configured
									? m.rag_wb_build_cap_configured()
									: m.rag_wb_build_cap_missing()}
							</span>
						))}
					</div>
					<p className="mt-3 text-[0.68rem] leading-5 text-(--ink-soft)">
						{m.rag_wb_build_caps_hint()}
					</p>
					{!embeddingReady && (
						<p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-(--sakura-deep)">
							<AlertCircle
								size={13}
								className="mt-0.5 shrink-0"
								aria-hidden="true"
							/>
							{m.rag_wb_build_embedding_missing()}
						</p>
					)}
					{actionError && (
						<p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-(--sakura-deep)">
							<AlertCircle
								size={13}
								className="mt-0.5 shrink-0"
								aria-hidden="true"
							/>
							{actionError}
						</p>
					)}
				</section>

				<div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
					<div className="space-y-5">
						<section className={`${wbCardClass} p-4`}>
							<h3 className="display-title text-sm font-bold text-(--ink)">
								{m.rag_wb_build_upload_title()}
							</h3>
							<p className="mt-1 text-xs leading-5 text-(--ink-soft)">
								{m.rag_kb_desc()}
							</p>
							<div className="mt-4">
								<label
									htmlFor="rag-upload-title"
									className="block text-[0.68rem] text-(--ink-soft)"
								>
									{m.rag_upload_title_label()}
								</label>
								<input
									id="rag-upload-title"
									value={uploadTitle}
									onChange={(event) => setUploadTitle(event.target.value)}
									placeholder={m.rag_upload_title_placeholder()}
									className={`${wbInputClass} mt-1.5`}
								/>
							</div>
							<input
								ref={fileInputRef}
								type="file"
								accept=".md,.markdown,.txt,.html,.htm,.pdf,.docx"
								className="hidden"
								onChange={(event) => void onUploadChange(event)}
							/>
							<button
								type="button"
								disabled={uploading || !embeddingReady}
								className={`${wbPrimaryButtonClass} mt-3 w-full`}
								onClick={() => fileInputRef.current?.click()}
							>
								{uploading ? (
									<Loader2
										className="animate-spin"
										size={13}
										aria-hidden="true"
									/>
								) : (
									<Upload size={13} aria-hidden="true" />
								)}
								{uploading ? m.rag_uploading() : m.rag_upload_button()}
							</button>
							{uploading && (
								<p className="mt-2 text-[0.68rem] text-(--ink-soft)">
									{m.rag_wb_build_uploading_index()}
								</p>
							)}
							{uploadMessage && (
								<p className="mt-2 flex items-center gap-1.5 text-xs text-(--ink)">
									<CheckCircle2
										size={13}
										aria-hidden="true"
										className="text-(--sakura)"
									/>
									{uploadMessage}
								</p>
							)}
							{uploadError && (
								<p className="mt-2 flex items-start gap-1.5 text-xs leading-5 text-(--sakura-deep)">
									<AlertCircle
										size={13}
										className="mt-0.5 shrink-0"
										aria-hidden="true"
									/>
									{uploadError}
								</p>
							)}
							<p className="mt-3 text-[0.66rem] leading-5 text-(--ink-soft)">
								{m.rag_upload_hint()}
							</p>
						</section>

						<section className={`${wbCardClass} p-4`}>
							<div className="flex items-start justify-between gap-2">
								<div>
									<h3 className="display-title text-sm font-bold text-(--ink)">
										{m.rag_platform_title()}
									</h3>
									<p className="mt-1 text-[0.68rem] leading-5 text-(--ink-soft)">
										{m.rag_platform_hint()}
									</p>
								</div>
							</div>
							<p className="mt-3 inline-flex rounded-full border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1 font-mono text-[0.64rem] text-(--ink-soft)">
								{m.rag_wb_build_platform_count({
									docs: platform?.documentCount ?? 0,
									chunks: platform?.chunkCount ?? 0,
								})}
							</p>
							{canReindex ? (
								<>
									<button
										type="button"
										disabled={reindexing}
										className={`${wbGhostButtonClass} mt-3`}
										onClick={() => void onReindex()}
									>
										<RefreshCw
											size={13}
											aria-hidden="true"
											className={reindexing ? "animate-spin" : undefined}
										/>
										{reindexing ? m.rag_reindexing() : m.rag_reindex_button()}
									</button>
									<p className="mt-2 text-[0.66rem] leading-5 text-(--ink-soft)">
										{m.rag_reindex_hint()}
									</p>
								</>
							) : (
								<p className="mt-2 text-[0.66rem] leading-5 text-(--ink-soft)">
									{m.rag_reindex_hint()}
								</p>
							)}
						</section>
					</div>

					<section className={`${wbCardClass} p-4`}>
						<div className="flex flex-wrap items-center justify-between gap-2">
							<h3 className="display-title text-sm font-bold text-(--ink)">
								{m.rag_wb_build_docs_title()}
							</h3>
							<span className="font-mono text-[0.64rem] text-(--ink-soft)">
								{m.rag_wb_build_workspace_count({
									docs: detail?.workspace.documentCount ?? 0,
									chunks: chunkCount,
								})}
							</span>
						</div>
						{detailLoading ? (
							<div className="mt-4 flex items-center justify-center gap-2 py-8 text-xs text-(--ink-soft)">
								<Loader2
									className="animate-spin"
									size={14}
									aria-hidden="true"
								/>
								{m.rag_wb_loading()}
							</div>
						) : documents.length === 0 ? (
							<p className="mt-4 rounded-lg border border-dashed border-(--chip-line) px-3 py-6 text-center text-xs text-(--ink-soft)">
								{m.rag_docs_empty()}
							</p>
						) : (
							<ul className="mt-3 space-y-2">
								{documents.map((document) => (
									<li
										key={document.id}
										className="flex items-start gap-2.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-3 py-2.5"
									>
										<span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-(--chip-line) bg-(--surface) text-(--sakura)">
											<FileText size={15} aria-hidden="true" />
										</span>
										<div className="min-w-0 flex-1">
											<p className="truncate text-xs font-medium text-(--ink)">
												{document.title}
											</p>
											<p className="mt-1 flex flex-wrap items-center gap-1.5 font-mono text-[0.6rem] text-(--ink-soft)">
												<span className="rounded-full border border-(--chip-line) px-1.5 py-0.5 uppercase">
													{document.sourceType}
												</span>
												<span>
													{document.chunkCount} {m.rag_status_chunks()}
												</span>
												<span>{documentStatusLabel(document)}</span>
												<span>
													{new Date(document.updatedAt).toLocaleDateString()}
												</span>
											</p>
										</div>
										<button
											type="button"
											className={wbDangerButtonClass}
											aria-label={m.rag_doc_delete()}
											title={m.rag_doc_delete()}
											onClick={() => void onDelete(document.id)}
										>
											<Trash2 size={13} aria-hidden="true" />
										</button>
									</li>
								))}
							</ul>
						)}
					</section>
				</div>
			</div>
		</div>
	);
}
