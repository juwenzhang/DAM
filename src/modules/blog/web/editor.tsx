import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
	ArrowLeft,
	FileUp,
	List,
	Loader2,
	RefreshCw,
	Save,
	Search,
	Send,
	Settings2,
	Sparkles,
	UserPlus,
	Users,
	Wand2,
	X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { formatLocalDate } from "#/lib/date";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import type { CollaboratorPanelView } from "#/modules/blog/application/collaborator.service.server";
import type { PostEditorInput } from "#/modules/blog/application/publish.service.server";
import {
	generateCoverPreviewFn,
	parseMarkdownImportFn,
	savePostFn,
	suggestCoverPromptFn,
} from "#/modules/blog/web/functions/admin.functions";
import {
	getCollaboratorPanelFn,
	inviteCollaboratorFn,
} from "#/modules/blog/web/functions/collaboration.functions";
import {
	type CollabConnectionStatus,
	type CollabPresenceUser,
	collabUserColor,
	type EditorHeading,
	MarkdownEditor,
	type MarkdownEditorCollabConfig,
} from "#/modules/blog/web/markdown-editor";
import type { CollabActiveSession } from "#/modules/collab/contracts/collab";
import { createCollabSessionFn } from "#/modules/collab/web/functions";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3.5 py-2.5 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

type AutoSaveStatus = "idle" | "saving" | "saved" | "error";

type CollabLiveState =
	| { status: "none" }
	| { status: "checking" }
	| { status: "ready"; session: CollabActiveSession }
	| { status: "disabled" };

const COLLAB_TOKEN_REFRESH_MS = 4 * 60 * 1000;

export interface BlogEditorProps {
	mode: "create" | "edit";
	initial?: PostEditorInput | null;
	initialCoverUrl?: string;
}

export function BlogEditor({
	mode,
	initial,
	initialCoverUrl,
}: BlogEditorProps) {
	const m = useM();
	const navigate = useNavigate();
	const router = useRouter();
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [saving, setSaving] = useState<"draft" | "publish" | null>(null);
	const savingRef = useRef(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [importing, setImporting] = useState(false);
	const [settingsOpen, setSettingsOpen] = useState(false);
	const [headings, setHeadings] = useState<EditorHeading[]>([]);
	const [autoSaveStatus, setAutoSaveStatus] = useState<AutoSaveStatus>("idle");
	const [lockedSlug, setLockedSlug] = useState(mode === "edit");

	const [title, setTitle] = useState(initial?.title ?? "");
	const [slug, setSlug] = useState(initial?.slug ?? "");
	const [description, setDescription] = useState(initial?.description ?? "");
	const [date, setDate] = useState(initial?.date ?? formatLocalDate());
	const [tagsInput, setTagsInput] = useState((initial?.tags ?? []).join(", "));
	const [titleEn, setTitleEn] = useState(initial?.titleEn ?? "");
	const [descriptionEn, setDescriptionEn] = useState(
		initial?.descriptionEn ?? "",
	);
	const [coverPrompt, setCoverPrompt] = useState(initial?.coverPrompt ?? "");
	const [coverImage, setCoverImage] = useState(initial?.coverImage ?? "");
	const [content, setContent] = useState(initial?.content ?? "");

	const [showEnglish, setShowEnglish] = useState(
		Boolean(initial?.titleEn || initial?.descriptionEn),
	);

	const [collabPanel, setCollabPanel] = useState<CollaboratorPanelView | null>(
		null,
	);
	const [collabLoading, setCollabLoading] = useState(false);
	const [collabError, setCollabError] = useState<string | null>(null);
	const [collabQuery, setCollabQuery] = useState("");
	const [invitingUserId, setInvitingUserId] = useState<string | null>(null);
	const [collabLive, setCollabLive] = useState<CollabLiveState>(() =>
		mode === "edit" && initial?.slug
			? { status: "checking" }
			: { status: "none" },
	);
	const [collabConnection, setCollabConnection] =
		useState<CollabConnectionStatus>("connecting");
	const [collabPresence, setCollabPresence] = useState<CollabPresenceUser[]>(
		[],
	);
	const collabTokenRef = useRef<{ token: string; issuedAt: number } | null>(
		null,
	);

	const [coverPreviewDataUrl, setCoverPreviewDataUrl] = useState<string | null>(
		null,
	);
	const [coverPreviewPrompt, setCoverPreviewPrompt] = useState<string | null>(
		null,
	);
	const [coverPreviewSource, setCoverPreviewSource] = useState<
		"imglink" | "fallback" | null
	>(null);
	const [generatingCover, setGeneratingCover] = useState(false);
	const [suggestingPrompt, setSuggestingPrompt] = useState(false);
	const [coverError, setCoverError] = useState<string | null>(null);
	const coverSeqRef = useRef(0);
	const lastCoverRequestPromptRef = useRef<string | null>(null);
	const initialPromptRef = useRef((initial?.coverPrompt ?? "").trim());

	const existingCoverPreview =
		initialCoverUrl && coverImage === (initial?.coverImage ?? "")
			? initialCoverUrl
			: coverImage && /^https?:/i.test(coverImage)
				? coverImage
				: "";
	const coverPreview = coverPreviewDataUrl || existingCoverPreview;

	const parsedTags = tagsInput
		.split(/[,，\s]+/)
		.map((tag) => tag.trim().toLowerCase())
		.filter(Boolean);

	const canSaveDraft = mode === "create" || initial?.status === "draft";
	const slugDisabled = mode === "edit" || lockedSlug;

	const signature = useMemo(
		() =>
			JSON.stringify({
				title,
				slug,
				description,
				date,
				tagsInput,
				titleEn,
				descriptionEn,
				coverPrompt,
				coverImage,
				content,
			}),
		[
			title,
			slug,
			description,
			date,
			tagsInput,
			titleEn,
			descriptionEn,
			coverPrompt,
			coverImage,
			content,
		],
	);
	const signatureRef = useRef(signature);
	signatureRef.current = signature;
	const savedSignatureRef = useRef<string | null>(null);

	const canAutoSave =
		canSaveDraft &&
		collabLive.status !== "ready" &&
		Boolean(
			title.trim() &&
				description.trim() &&
				slug.trim() &&
				date.trim() &&
				content.trim(),
		);

	// biome-ignore lint/correctness/useExhaustiveDependencies: 仅由表单签名变化触发防抖自动保存
	useEffect(() => {
		if (savedSignatureRef.current === null) {
			savedSignatureRef.current = signature;
			return;
		}
		if (!canAutoSave) return;
		if (signature === savedSignatureRef.current) return;
		const timer = window.setTimeout(() => {
			void runAutoSave(signature);
		}, 1800);
		return () => window.clearTimeout(timer);
	}, [signature, canAutoSave]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: 仅由提示词变化触发防抖预览
	useEffect(() => {
		const prompt = coverPrompt.trim();
		if (!prompt || prompt === initialPromptRef.current) return;
		if (
			prompt === coverPreviewPrompt ||
			prompt === lastCoverRequestPromptRef.current
		) {
			return;
		}
		const timer = window.setTimeout(() => {
			void requestCoverPreview(prompt);
		}, 700);
		return () => window.clearTimeout(timer);
	}, [coverPrompt, coverPreviewPrompt]);

	useEffect(() => {
		if (mode !== "edit" || !initial?.slug) return;
		let cancelled = false;
		setCollabLoading(true);
		setCollabError(null);
		void getCollaboratorPanelFn({ data: initial.slug })
			.then((panel) => {
				if (!cancelled) setCollabPanel(panel);
			})
			.catch((panelError) => {
				if (!cancelled) {
					setCollabError(
						panelError instanceof Error ? panelError.message : m.editor_error(),
					);
				}
			})
			.finally(() => {
				if (!cancelled) setCollabLoading(false);
			});
		return () => {
			cancelled = true;
		};
	}, [mode, initial?.slug, m]);

	useEffect(() => {
		if (mode !== "edit" || !initial?.slug) return;
		let cancelled = false;
		collabTokenRef.current = null;
		setCollabLive({ status: "checking" });
		void createCollabSessionFn({ data: { slug: initial.slug } })
			.then((session) => {
				if (cancelled) return;
				if (session.enabled) {
					collabTokenRef.current = {
						token: session.token,
						issuedAt: Date.now(),
					};
					setCollabLive({ status: "ready", session });
				} else {
					setCollabLive({ status: "disabled" });
				}
			})
			.catch(() => {
				if (!cancelled) setCollabLive({ status: "disabled" });
			});
		return () => {
			cancelled = true;
		};
	}, [mode, initial?.slug]);

	async function resolveCollabToken(): Promise<string> {
		const slugValue = initial?.slug;
		if (!slugValue) throw new Error("缺少文章 slug");
		const cached = collabTokenRef.current;
		if (cached && Date.now() - cached.issuedAt < COLLAB_TOKEN_REFRESH_MS) {
			return cached.token;
		}
		const session = await createCollabSessionFn({ data: { slug: slugValue } });
		if (!session.enabled) throw new Error("协同服务未配置");
		collabTokenRef.current = { token: session.token, issuedAt: Date.now() };
		return session.token;
	}

	const filteredCandidates = useMemo(() => {
		if (!collabPanel) return [];
		const query = collabQuery.trim().toLowerCase();
		if (!query) return collabPanel.candidates;
		return collabPanel.candidates.filter(
			(candidate) =>
				candidate.name.toLowerCase().includes(query) ||
				candidate.githubLogin.toLowerCase().includes(query),
		);
	}, [collabPanel, collabQuery]);

	const buildPayload = (status: "draft" | "published"): PostEditorInput => ({
		slug: slug.trim().toLowerCase(),
		title: title.trim(),
		titleEn: titleEn.trim() || undefined,
		description: description.trim(),
		descriptionEn: descriptionEn.trim() || undefined,
		date: date.trim(),
		tags: parsedTags,
		coverImage: coverImage.trim() || undefined,
		coverPrompt: coverPrompt.trim() || undefined,
		status,
		content,
	});

	async function requestCoverPreview(
		promptOverride: string,
		options: { force?: boolean } = {},
	) {
		const prompt = promptOverride.trim();
		if (
			!options.force &&
			prompt &&
			prompt === coverPreviewPrompt &&
			coverPreviewDataUrl
		) {
			return { dataUrl: coverPreviewDataUrl };
		}
		const seq = ++coverSeqRef.current;
		lastCoverRequestPromptRef.current = prompt;
		setGeneratingCover(true);
		setCoverError(null);
		try {
			const result = await generateCoverPreviewFn({
				data: {
					slug: slug.trim().toLowerCase() || "preview",
					title: title.trim(),
					description: description.trim(),
					tags: parsedTags,
					content: content.slice(0, 4000),
					prompt: prompt || undefined,
				},
			});
			if (seq !== coverSeqRef.current) return null;
			setCoverPreviewDataUrl(result.dataUrl);
			setCoverPreviewPrompt(prompt);
			setCoverPreviewSource(result.source);
			return result;
		} catch (previewErrorValue) {
			if (seq === coverSeqRef.current) {
				setCoverError(
					previewErrorValue instanceof Error
						? previewErrorValue.message
						: m.editor_cover_preview_error(),
				);
			}
			return null;
		} finally {
			if (seq === coverSeqRef.current) setGeneratingCover(false);
		}
	}

	async function runAutoSave(targetSignature: string) {
		if (savingRef.current) return;
		if (typeof navigator !== "undefined" && !navigator.onLine) return;
		if (!canSaveDraft) return;
		savingRef.current = true;
		setAutoSaveStatus("saving");
		try {
			const result = await savePostFn({
				data: buildPayload("draft"),
			});
			savedSignatureRef.current = targetSignature;
			if (mode === "create") setLockedSlug(true);
			if (signatureRef.current === targetSignature) {
				setAutoSaveStatus("saved");
			}
			if (mode === "create") {
				setSlug(result.slug);
			}
		} catch {
			setAutoSaveStatus("error");
		} finally {
			savingRef.current = false;
		}
	}

	async function handleSuggestCoverPrompt() {
		setSuggestingPrompt(true);
		setCoverError(null);
		setNotice(null);
		try {
			const result = await suggestCoverPromptFn({
				data: {
					slug: slug.trim().toLowerCase() || "preview",
					title: title.trim(),
					description: description.trim(),
					tags: parsedTags,
					content: content.slice(0, 4000),
					prompt: coverPrompt.trim() || undefined,
				},
			});
			setCoverPrompt(result.prompt);
			setNotice(
				result.source === "ai"
					? m.editor_cover_prompt_ai()
					: m.editor_cover_prompt_fallback(),
			);
			await requestCoverPreview(result.prompt, { force: true });
		} catch (suggestError) {
			setCoverError(
				suggestError instanceof Error
					? suggestError.message
					: m.editor_cover_preview_error(),
			);
		} finally {
			setSuggestingPrompt(false);
		}
	}

	async function handleImportFile(file: File) {
		setError(null);
		setNotice(null);
		if (file.size > 500_000) {
			setError("Markdown 文件过大（超过 500KB）");
			return;
		}
		setImporting(true);
		try {
			const raw = await file.text();
			const parsed = await parseMarkdownImportFn({
				data: { raw, filename: file.name },
			});
			setTitle(parsed.title);
			setSlug(parsed.slug);
			setDescription(parsed.description);
			setDate(parsed.date);
			setTagsInput(parsed.tags.join(", "));
			setTitleEn(parsed.titleEn ?? "");
			setDescriptionEn(parsed.descriptionEn ?? "");
			setCoverPrompt(parsed.coverPrompt ?? "");
			setCoverImage(parsed.coverImage ?? "");
			setContent(parsed.content);
			coverSeqRef.current += 1;
			setCoverPreviewDataUrl(null);
			setCoverPreviewPrompt(null);
			setCoverPreviewSource(null);
			setCoverError(null);
			lastCoverRequestPromptRef.current = null;
			if (parsed.titleEn || parsed.descriptionEn) setShowEnglish(true);
			setNotice(`已导入 ${file.name}`);
		} catch (importError) {
			setError(
				importError instanceof Error
					? importError.message
					: "Markdown 解析失败",
			);
		} finally {
			setImporting(false);
		}
	}

	async function handleSave(status: "draft" | "published") {
		if (savingRef.current) return;
		setError(null);
		setNotice(null);
		savingRef.current = true;
		setSaving(status === "draft" ? "draft" : "publish");
		try {
			let coverImageDataUrl: string | undefined;
			if (status === "published") {
				const currentPrompt = coverPrompt.trim();
				if (coverPreviewDataUrl && coverPreviewPrompt === currentPrompt) {
					coverImageDataUrl = coverPreviewDataUrl;
				}
				const promptChanged = currentPrompt !== initialPromptRef.current;
				const needsPreview =
					currentPrompt &&
					!coverImageDataUrl &&
					(promptChanged || mode === "create");
				if (needsPreview) {
					const generated = await requestCoverPreview(currentPrompt, {
						force: true,
					});
					if (generated?.dataUrl) coverImageDataUrl = generated.dataUrl;
				}
			}
			const result = await savePostFn({
				data: {
					...buildPayload(status),
					coverImageDataUrl,
				},
			});
			savedSignatureRef.current = signatureRef.current;
			setAutoSaveStatus("saved");
			if (status === "published") {
				await router.invalidate();
				navigate({
					to: "/blog/$slug",
					params: { slug: result.slug },
				});
				return;
			}
			setNotice(m.editor_success_draft());
			if (mode === "create") setLockedSlug(true);
			await router.invalidate();
		} catch (saveError) {
			setError(
				saveError instanceof Error ? saveError.message : m.editor_error(),
			);
		} finally {
			savingRef.current = false;
			setSaving(null);
		}
	}

	async function handleInvite(userId: string) {
		if (!initial?.slug || invitingUserId) return;
		setInvitingUserId(userId);
		setCollabError(null);
		try {
			const result = await inviteCollaboratorFn({
				data: { slug: initial.slug, userId },
			});
			setNotice(
				result.alreadyCollaborator
					? m.editor_collab_exists()
					: m.editor_collab_invited(),
			);
			setCollabPanel((panel) => {
				if (!panel) return panel;
				const candidate = panel.candidates.find((item) => item.id === userId);
				if (!candidate) return panel;
				return {
					...panel,
					candidates: panel.candidates.filter((item) => item.id !== userId),
					collaborators: [
						...panel.collaborators,
						{ ...candidate, role: "collaborator" },
					],
				};
			});
		} catch (inviteError) {
			setCollabError(
				inviteError instanceof Error ? inviteError.message : m.editor_error(),
			);
		} finally {
			setInvitingUserId(null);
		}
	}

	function handleTocClick(index: number) {
		const root = document.querySelector(".dam-editor .ProseMirror");
		const nodes = root?.querySelectorAll("h1, h2, h3");
		const target = nodes?.[index];
		if (target instanceof HTMLElement) {
			target.scrollIntoView({ behavior: "smooth", block: "start" });
		}
	}

	const autoSaveLabel =
		saving !== null
			? m.editor_saving()
			: autoSaveStatus === "saving"
				? m.editor_autosave_saving()
				: autoSaveStatus === "saved"
					? m.editor_autosave_saved()
					: autoSaveStatus === "error"
						? m.editor_autosave_error()
						: collabLive.status === "ready"
							? m.editor_collab_autosave_off()
							: !canSaveDraft
								? m.editor_autosave_local()
								: null;

	const collabConfig: MarkdownEditorCollabConfig | undefined =
		collabLive.status === "ready"
			? {
					url: collabLive.session.url,
					documentName: collabLive.session.documentName,
					initialStateBase64: collabLive.session.stateBase64,
					token: resolveCollabToken,
					user: {
						id: collabLive.session.user.id,
						name: collabLive.session.user.name,
						color: collabUserColor(collabLive.session.user.id),
					},
					loadingLabel: m.editor_collab_connecting(),
					onStatusChange: setCollabConnection,
					onPresenceChange: setCollabPresence,
				}
			: undefined;

	const collabConnectionLabel =
		collabConnection === "connected"
			? m.editor_collab_connected()
			: collabConnection === "disconnected"
				? m.editor_collab_reconnecting()
				: collabConnection === "error"
					? m.editor_collab_failed()
					: m.editor_collab_connecting();
	const collabConnectionDot =
		collabConnection === "connected"
			? "bg-emerald-400"
			: collabConnection === "error"
				? "bg-red-400"
				: "bg-amber-300";

	const hasSettingsIssue = !title.trim() || !slug.trim() || !description.trim();

	return (
		<div className="space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex flex-wrap items-center gap-3">
					<Link
						to="/blog"
						preload="intent"
						className="inline-flex items-center gap-1.5 font-mono text-xs text-(--ink-soft) no-underline hover:text-(--sakura)"
					>
						<ArrowLeft size={14} aria-hidden="true" />
						{m.editor_back_to_blog()}
					</Link>
					<span className="font-mono text-[0.68rem] tracking-[0.18em] text-(--ink-soft) uppercase">
						{m.editor_kicker()}
					</span>
					{mode === "edit" && (
						<code className="rounded-md border border-(--line) bg-(--chip-bg) px-2 py-0.5 font-mono text-[0.68rem] text-(--sakura)">
							{initial?.slug ?? slug}
						</code>
					)}
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<input
						ref={fileInputRef}
						type="file"
						accept=".md,.markdown,text/markdown,text/plain"
						className="hidden"
						onChange={(event) => {
							const file = event.target.files?.[0];
							if (file) void handleImportFile(file);
							event.target.value = "";
						}}
					/>
					<Button
						type="button"
						variant="outline"
						size="sm"
						disabled={importing || saving !== null}
						onClick={() => fileInputRef.current?.click()}
					>
						{importing ? (
							<Loader2 className="animate-spin" aria-hidden="true" />
						) : (
							<FileUp aria-hidden="true" />
						)}
						{m.editor_import()}
					</Button>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => setSettingsOpen(true)}
					>
						<Settings2 aria-hidden="true" />
						{m.editor_settings()}
						{hasSettingsIssue && (
							<span
								className="ml-0.5 h-1.5 w-1.5 rounded-full bg-(--sakura)"
								aria-hidden="true"
							/>
						)}
					</Button>
					{canSaveDraft && (
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={saving !== null || autoSaveStatus === "saving"}
							onClick={() => void handleSave("draft")}
						>
							{saving === "draft" ? (
								<Loader2 className="animate-spin" aria-hidden="true" />
							) : (
								<Save aria-hidden="true" />
							)}
							{saving === "draft" ? m.editor_saving() : m.editor_save_draft()}
						</Button>
					)}
					<Button
						type="button"
						size="sm"
						disabled={saving !== null || autoSaveStatus === "saving"}
						onClick={() => void handleSave("published")}
					>
						{saving === "publish" ? (
							<Loader2 className="animate-spin" aria-hidden="true" />
						) : (
							<Send aria-hidden="true" />
						)}
						{saving === "publish"
							? m.editor_saving()
							: mode === "edit"
								? m.editor_update()
								: m.editor_publish()}
					</Button>
				</div>
			</div>

			{error && (
				<div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
					{error}
				</div>
			)}
			{notice && (
				<div className="rounded-xl border border-(--line-strong) bg-(--chip-bg) px-4 py-3 text-sm text-(--sakura)">
					{notice}
				</div>
			)}

			<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_19rem]">
				<Card className="island-shell hud-corners rounded-2xl p-5 md:p-7">
					<div className="flex flex-wrap items-center gap-2">
						<Badge
							variant="outline"
							className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.68rem] text-(--ink-soft)"
						>
							{initial?.status === "published"
								? m.editor_status_published()
								: initial?.status === "pending_review"
									? m.editor_status_pending_review()
									: m.editor_status_draft()}
						</Badge>
						{autoSaveLabel && (
							<span
								className={cn(
									"font-mono text-[0.68rem]",
									autoSaveStatus === "error" || autoSaveStatus === "saving"
										? "text-amber-300"
										: "text-(--ink-soft)",
								)}
							>
								{autoSaveLabel}
							</span>
						)}
					</div>
					<input
						id="post-title"
						value={title}
						onChange={(event) => setTitle(event.target.value)}
						className="mt-3 w-full border-0 border-b border-(--line) bg-transparent pb-3 text-2xl font-semibold tracking-tight text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/50 focus:border-(--sakura) md:text-3xl"
						placeholder={m.editor_field_title()}
						aria-label={m.editor_field_title()}
					/>
					<p className="mt-2 text-xs text-(--ink-soft)">
						{m.editor_content_hint()}
					</p>
					<div className="mt-5">
						{collabLive.status === "checking" ? (
							<div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-(--ink-soft)">
								<Loader2
									size={15}
									className="animate-spin"
									aria-hidden="true"
								/>
								{m.editor_collab_connecting()}
							</div>
						) : (
							<MarkdownEditor
								value={content}
								onChange={setContent}
								onHeadingsChange={setHeadings}
								placeholder={m.editor_preview_empty()}
								collab={collabConfig}
							/>
						)}
					</div>
				</Card>

				<div className="space-y-5">
					<Card className="island-shell hud-corners rounded-2xl p-5">
						<div className="flex items-center gap-2">
							<List size={15} className="text-(--sakura)" aria-hidden="true" />
							<h3 className="text-sm font-semibold text-(--ink)">
								{m.editor_toc_title()}
							</h3>
						</div>
						{headings.length === 0 ? (
							<p className="mt-3 text-xs leading-6 text-(--ink-soft)">
								{m.editor_toc_empty()}
							</p>
						) : (
							<nav className="mt-3 space-y-1" aria-label={m.editor_toc_title()}>
								{headings.map((heading) => (
									<button
										key={heading.id}
										type="button"
										onClick={() => handleTocClick(heading.index)}
										className={cn(
											"block w-full rounded-lg px-2 py-1.5 text-left text-xs leading-5 text-(--ink-soft) transition-colors hover:bg-(--chip-bg) hover:text-(--sakura)",
											heading.level === 1 &&
												"font-medium text-(--ink) hover:text-(--sakura)",
											heading.level === 2 && "pl-4",
											heading.level === 3 && "pl-7",
										)}
									>
										{heading.text}
									</button>
								))}
							</nav>
						)}
					</Card>

					<Card className="island-shell hud-corners rounded-2xl p-5">
						<div className="flex items-center gap-2">
							<Users size={15} className="text-(--sakura)" aria-hidden="true" />
							<h3 className="text-sm font-semibold text-(--ink)">
								{m.editor_collab_title()}
							</h3>
						</div>
						<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
							{m.editor_collab_hint()}
						</p>
						{collabLive.status === "ready" && (
							<div className="mt-3 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2">
								<div className="flex items-center gap-2 text-xs text-(--ink-soft)">
									<span
										className={cn(
											"h-1.5 w-1.5 shrink-0 rounded-full",
											collabConnectionDot,
										)}
										aria-hidden="true"
									/>
									<span>{collabConnectionLabel}</span>
								</div>
								{collabConnection === "connected" && (
									<p className="mt-1.5 text-[0.68rem] leading-5 text-(--ink-soft)">
										{m.editor_collab_online({
											count: String(Math.max(1, collabPresence.length)),
										})}
										{collabPresence.length > 0
											? ` · ${collabPresence
													.slice(0, 3)
													.map((user) => user.name)
													.join(", ")}`
											: ""}
									</p>
								)}
							</div>
						)}
						{collabLive.status === "disabled" && (
							<p className="mt-3 text-xs leading-5 text-(--ink-soft)">
								{m.editor_collab_offline()}
							</p>
						)}
						{mode === "create" ? (
							<p className="mt-3 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-xs text-(--ink-soft)">
								{m.editor_collab_need_save()}
							</p>
						) : collabLoading ? (
							<div className="mt-3 flex items-center gap-2 text-xs text-(--ink-soft)">
								<Loader2
									size={13}
									className="animate-spin"
									aria-hidden="true"
								/>
								{m.editor_saving()}
							</div>
						) : collabPanel ? (
							<div className="mt-3 space-y-4">
								{collabPanel.collaborators.length > 0 && (
									<ul className="space-y-2">
										{collabPanel.collaborators.map((member) => (
											<li key={member.id} className="flex items-center gap-2.5">
												{member.avatarUrl ? (
													<img
														src={member.avatarUrl}
														alt=""
														className="h-6 w-6 rounded-full object-cover"
														loading="lazy"
													/>
												) : (
													<span className="flex h-6 w-6 items-center justify-center rounded-full bg-(--chip-bg) text-[0.65rem] text-(--ink-soft)">
														{member.name.slice(0, 1).toUpperCase()}
													</span>
												)}
												<span className="min-w-0 flex-1 truncate text-xs text-(--ink)">
													{member.name}
												</span>
												<Badge
													variant="outline"
													className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)"
												>
													{member.role === "author"
														? m.editor_collab_author()
														: m.editor_collab_member()}
												</Badge>
											</li>
										))}
									</ul>
								)}
								{collabPanel.canInvite ? (
									<>
										<div className="relative">
											<Search
												size={13}
												className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-(--ink-soft)"
												aria-hidden="true"
											/>
											<input
												value={collabQuery}
												onChange={(event) => setCollabQuery(event.target.value)}
												placeholder={m.editor_collab_search()}
												aria-label={m.editor_collab_search()}
												className={cn(inputClass, "py-2 pl-8 text-xs")}
											/>
										</div>
										{filteredCandidates.length === 0 ? (
											<p className="text-xs text-(--ink-soft)">
												{m.editor_collab_empty()}
											</p>
										) : (
											<ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1">
												{filteredCandidates.map((candidate) => (
													<li
														key={candidate.id}
														className="flex items-center gap-2.5 rounded-lg px-1.5 py-1"
													>
														{candidate.avatarUrl ? (
															<img
																src={candidate.avatarUrl}
																alt=""
																className="h-6 w-6 rounded-full object-cover"
																loading="lazy"
															/>
														) : (
															<span className="flex h-6 w-6 items-center justify-center rounded-full bg-(--chip-bg) text-[0.65rem] text-(--ink-soft)">
																{candidate.name.slice(0, 1).toUpperCase()}
															</span>
														)}
														<span className="min-w-0 flex-1">
															<span className="block truncate text-xs text-(--ink)">
																{candidate.name}
															</span>
															<span className="block truncate font-mono text-[0.62rem] text-(--ink-soft)">
																@{candidate.githubLogin}
															</span>
														</span>
														<Button
															type="button"
															variant="outline"
															size="sm"
															className="h-7 px-2 text-[0.68rem]"
															disabled={invitingUserId !== null}
															onClick={() => void handleInvite(candidate.id)}
														>
															{invitingUserId === candidate.id ? (
																<Loader2
																	size={12}
																	className="animate-spin"
																	aria-hidden="true"
																/>
															) : (
																<UserPlus size={12} aria-hidden="true" />
															)}
															{invitingUserId === candidate.id
																? m.editor_collab_inviting()
																: m.editor_collab_invite()}
														</Button>
													</li>
												))}
											</ul>
										)}
									</>
								) : (
									<p className="text-xs text-(--ink-soft)">
										{initial?.status === "draft"
											? m.editor_collab_need_save()
											: ""}
									</p>
								)}
							</div>
						) : null}
						{collabError && (
							<p className="mt-2 text-xs leading-5 text-red-300">
								{collabError}
							</p>
						)}
					</Card>
				</div>
			</div>

			{settingsOpen && (
				<div className="fixed inset-0 z-50 flex justify-end">
					<button
						type="button"
						aria-label={m.editor_settings_close()}
						className="absolute inset-0 bg-black/55 backdrop-blur-sm"
						onClick={() => setSettingsOpen(false)}
					/>
					<aside
						role="dialog"
						aria-modal="true"
						aria-label={m.editor_settings()}
						className="relative z-10 h-full w-full max-w-md overflow-y-auto border-l border-(--line) bg-(--bg) p-5 shadow-2xl"
					>
						<div className="flex items-center justify-between gap-3">
							<h2 className="text-base font-semibold text-(--ink)">
								{m.editor_settings()}
							</h2>
							<button
								type="button"
								onClick={() => setSettingsOpen(false)}
								aria-label={m.editor_settings_close()}
								className="rounded-lg p-1.5 text-(--ink-soft) transition-colors hover:bg-(--chip-bg) hover:text-(--sakura)"
							>
								<X size={16} aria-hidden="true" />
							</button>
						</div>

						<div className="mt-5 space-y-5">
							<Card className="island-shell hud-corners rounded-2xl p-4">
								<div className="space-y-4">
									<div>
										<label
											htmlFor="post-slug"
											className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
										>
											{m.editor_field_slug()}
										</label>
										<input
											id="post-slug"
											value={slug}
											onChange={(event) => setSlug(event.target.value)}
											className={cn(inputClass, "font-mono")}
											placeholder="my-new-post"
											disabled={slugDisabled}
										/>
									</div>
									<div>
										<label
											htmlFor="post-date"
											className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
										>
											{m.editor_field_date()}
										</label>
										<input
											id="post-date"
											type="date"
											value={date}
											onChange={(event) => setDate(event.target.value)}
											className={inputClass}
										/>
									</div>
									<div>
										<label
											htmlFor="post-description"
											className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
										>
											{m.editor_field_description()}
										</label>
										<textarea
											id="post-description"
											value={description}
											onChange={(event) => setDescription(event.target.value)}
											rows={3}
											className={inputClass}
											placeholder="2-3 句话说明文章要解决的问题与核心思路，用于列表、SEO 与社交分享"
										/>
									</div>
									<div>
										<label
											htmlFor="post-tags"
											className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
										>
											{m.editor_field_tags()}
										</label>
										<input
											id="post-tags"
											value={tagsInput}
											onChange={(event) => setTagsInput(event.target.value)}
											className={inputClass}
											placeholder="tanstack-start, mcp, star"
										/>
									</div>

									<button
										type="button"
										onClick={() => setShowEnglish((value) => !value)}
										className="font-mono text-xs text-(--sakura) underline-offset-4 hover:underline"
									>
										{showEnglish
											? "收起英文信息"
											: "展开英文信息（titleEn / descriptionEn）"}
									</button>
									{showEnglish && (
										<div className="space-y-4 rounded-xl border border-(--line) p-4">
											<div>
												<label
													htmlFor="post-title-en"
													className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
												>
													{m.editor_field_title_en()}
												</label>
												<input
													id="post-title-en"
													value={titleEn}
													onChange={(event) => setTitleEn(event.target.value)}
													className={inputClass}
												/>
											</div>
											<div>
												<label
													htmlFor="post-description-en"
													className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
												>
													{m.editor_field_description_en()}
												</label>
												<textarea
													id="post-description-en"
													value={descriptionEn}
													onChange={(event) =>
														setDescriptionEn(event.target.value)
													}
													rows={2}
													className={inputClass}
												/>
											</div>
										</div>
									)}
								</div>
							</Card>

							<Card className="island-shell hud-corners rounded-2xl p-4">
								<div className="flex items-center gap-2">
									<Sparkles
										size={16}
										className="text-(--sakura)"
										aria-hidden="true"
									/>
									<h3 className="text-sm font-semibold text-(--ink)">
										{m.editor_cover_auto()}
									</h3>
								</div>
								<div className="relative mt-4 overflow-hidden rounded-xl border border-(--line) bg-(--chip-bg)">
									{coverPreview ? (
										<img
											src={coverPreview}
											alt={m.editor_cover_preview_alt()}
											className="aspect-[1200/630] w-full object-cover"
										/>
									) : (
										<div className="flex aspect-[1200/630] items-center justify-center px-4 text-center text-xs text-(--ink-soft)">
											{m.editor_cover_auto()}
										</div>
									)}
									{generatingCover && (
										<div className="absolute inset-0 flex items-center justify-center gap-2 bg-black/45 px-3 text-center text-xs text-white backdrop-blur-[2px]">
											<Loader2
												size={15}
												className="animate-spin"
												aria-hidden="true"
											/>
											{m.editor_cover_generating()}
										</div>
									)}
								</div>
								{coverPreviewSource === "fallback" && (
									<p className="mt-2 text-xs leading-5 text-amber-300">
										{m.editor_cover_preview_fallback()}
									</p>
								)}
								{coverError && (
									<p className="mt-2 text-xs leading-5 text-red-300">
										{coverError}
									</p>
								)}
								<div className="mt-4">
									<label
										htmlFor="post-cover-prompt"
										className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
									>
										{m.editor_field_cover_prompt()}
									</label>
									<textarea
										id="post-cover-prompt"
										value={coverPrompt}
										onChange={(event) => setCoverPrompt(event.target.value)}
										rows={3}
										className={inputClass}
										placeholder="可选：补充画面元素"
									/>
									<div className="mt-3 flex flex-wrap gap-2">
										<Button
											type="button"
											variant="outline"
											size="sm"
											disabled={suggestingPrompt || saving !== null}
											onClick={() => void handleSuggestCoverPrompt()}
										>
											{suggestingPrompt ? (
												<Loader2 className="animate-spin" aria-hidden="true" />
											) : (
												<Wand2 aria-hidden="true" />
											)}
											{suggestingPrompt
												? m.editor_cover_generating_prompt()
												: m.editor_cover_generate_prompt()}
										</Button>
										<Button
											type="button"
											variant="outline"
											size="sm"
											disabled={
												generatingCover || suggestingPrompt || saving !== null
											}
											onClick={() =>
												void requestCoverPreview(coverPrompt.trim(), {
													force: true,
												})
											}
										>
											{generatingCover ? (
												<Loader2 className="animate-spin" aria-hidden="true" />
											) : (
												<RefreshCw aria-hidden="true" />
											)}
											{generatingCover
												? m.editor_cover_generating()
												: m.editor_cover_generate_preview()}
										</Button>
									</div>
									<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
										{m.editor_field_cover_hint()}
									</p>
									<p className="mt-1 text-xs leading-6 text-(--ink-soft)">
										{m.editor_cover_upload_hint()}
									</p>
								</div>
							</Card>

							<div className="space-y-3">
								{canSaveDraft && (
									<Button
										type="button"
										variant="outline"
										className="w-full"
										disabled={saving !== null}
										onClick={() => void handleSave("draft")}
									>
										{saving === "draft" ? (
											<Loader2 className="animate-spin" aria-hidden="true" />
										) : (
											<Save aria-hidden="true" />
										)}
										{saving === "draft"
											? m.editor_saving()
											: m.editor_save_draft()}
									</Button>
								)}
								<Button
									type="button"
									className="w-full"
									disabled={saving !== null}
									onClick={() => void handleSave("published")}
								>
									{saving === "publish" ? (
										<Loader2 className="animate-spin" aria-hidden="true" />
									) : (
										<Send aria-hidden="true" />
									)}
									{saving === "publish"
										? m.editor_saving()
										: mode === "edit"
											? m.editor_update()
											: m.editor_publish()}
								</Button>
								<Button asChild variant="ghost" className="w-full">
									<Link to="/blog" preload="intent">
										{m.editor_cancel()}
									</Link>
								</Button>
							</div>
						</div>
					</aside>
				</div>
			)}
		</div>
	);
}
