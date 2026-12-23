import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import {
	ArrowLeft,
	Eye,
	FileUp,
	Loader2,
	Pencil,
	RefreshCw,
	Save,
	Send,
	Sparkles,
	Wand2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MarkdownContent } from "#/components/markdown-content";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { formatLocalDate } from "#/lib/date";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import type { PostEditorInput } from "#/modules/blog/application/publish.service.server";
import {
	generateCoverPreviewFn,
	parseMarkdownImportFn,
	renderMarkdownPreviewFn,
	savePostFn,
	suggestCoverPromptFn,
} from "#/modules/blog/web/functions/admin.functions";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3.5 py-2.5 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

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
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [importing, setImporting] = useState(false);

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

	const [previewHtml, setPreviewHtml] = useState("");
	const [previewRendering, setPreviewRendering] = useState(false);
	const [previewError, setPreviewError] = useState<string | null>(null);
	const [mobilePane, setMobilePane] = useState<"edit" | "preview">("edit");
	const previewSeqRef = useRef(0);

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

	useEffect(() => {
		const source = content;
		const seq = ++previewSeqRef.current;
		if (!source.trim()) {
			setPreviewHtml("");
			setPreviewRendering(false);
			setPreviewError(null);
			return;
		}
		const timer = window.setTimeout(() => {
			setPreviewRendering(true);
			void (async () => {
				try {
					const result = await renderMarkdownPreviewFn({
						data: { content: source },
					});
					if (seq !== previewSeqRef.current) return;
					setPreviewHtml(result.html);
					setPreviewError(null);
				} catch (renderError) {
					if (seq !== previewSeqRef.current) return;
					setPreviewError(
						renderError instanceof Error
							? renderError.message
							: m.editor_preview_error(),
					);
				} finally {
					if (seq === previewSeqRef.current) {
						setPreviewRendering(false);
					}
				}
			})();
		}, 320);
		return () => window.clearTimeout(timer);
	}, [content, m]);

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
		setError(null);
		setNotice(null);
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
			if (status === "published") {
				await router.invalidate();
				navigate({
					to: "/blog/$slug",
					params: { slug: result.slug },
				});
				return;
			}
			setNotice(m.editor_success_draft());
			if (mode === "create") {
				await router.invalidate();
				navigate({
					to: "/blog/edit/$slug",
					params: { slug: result.slug },
				});
			} else {
				await router.invalidate();
			}
		} catch (saveError) {
			setError(
				saveError instanceof Error ? saveError.message : m.editor_error(),
			);
		} finally {
			setSaving(null);
		}
	}

	return (
		<div className="space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<Link
					to="/blog"
					preload="intent"
					className="inline-flex items-center gap-1.5 font-mono text-xs text-(--ink-soft) no-underline hover:text-(--sakura)"
				>
					<ArrowLeft size={14} aria-hidden="true" />
					{m.editor_back_to_blog()}
				</Link>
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
					<Badge
						variant="outline"
						className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.68rem] text-(--ink-soft)"
					>
						{m.editor_import_hint()}
					</Badge>
				</div>
			</div>

			{mode === "edit" && (
				<Card className="island-shell hud-corners rounded-2xl p-4">
					<div className="flex flex-wrap items-center justify-between gap-2 text-sm">
						<span className="text-(--ink-soft)">
							{m.editor_title_edit()}:{" "}
							<code className="text-(--sakura)">{slug}</code>
						</span>
						<Link
							to="/blog/$slug"
							params={{ slug }}
							preload="intent"
							className="font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
						>
							{m.auth_back_home()} →
						</Link>
					</div>
				</Card>
			)}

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

			<div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
				<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
					<div className="space-y-5">
						<div>
							<label
								htmlFor="post-title"
								className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
							>
								{m.editor_field_title()}
							</label>
							<input
								id="post-title"
								value={title}
								onChange={(event) => setTitle(event.target.value)}
								className={inputClass}
								placeholder="文章标题"
							/>
						</div>
						<div className="grid gap-4 sm:grid-cols-2">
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
									disabled={mode === "edit"}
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
								placeholder="2-3 句话直接答案，用于列表、SEO 与社交分享"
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
										onChange={(event) => setDescriptionEn(event.target.value)}
										rows={2}
										className={inputClass}
									/>
								</div>
							</div>
						)}
					</div>
				</Card>

				<div className="space-y-5">
					<Card className="island-shell hud-corners rounded-2xl p-5">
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

					<Card className="island-shell hud-corners rounded-2xl p-5">
						<div className="space-y-3">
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
								{saving === "draft" ? m.editor_saving() : m.editor_save_draft()}
							</Button>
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
					</Card>
				</div>
			</div>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div>
						<label
							htmlFor="post-content"
							className="block text-xs font-medium text-(--ink-soft)"
						>
							{m.editor_field_content()}
						</label>
						<p className="mt-1 text-xs text-(--ink-soft)">
							{m.editor_field_content_hint()}
						</p>
					</div>
					<div className="flex items-center gap-1 rounded-lg border border-(--line) bg-(--chip-bg) p-1 lg:hidden">
						<button
							type="button"
							onClick={() => setMobilePane("edit")}
							className={cn(
								"inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-colors",
								mobilePane === "edit"
									? "bg-(--sakura)/15 text-(--sakura)"
									: "text-(--ink-soft)",
							)}
						>
							<Pencil size={13} aria-hidden="true" />
							{m.editor_content_edit_tab()}
						</button>
						<button
							type="button"
							onClick={() => setMobilePane("preview")}
							className={cn(
								"inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs transition-colors",
								mobilePane === "preview"
									? "bg-(--sakura)/15 text-(--sakura)"
									: "text-(--ink-soft)",
							)}
						>
							<Eye size={13} aria-hidden="true" />
							{m.editor_content_preview_tab()}
						</button>
					</div>
				</div>
				<div className="mt-4 grid gap-4 lg:grid-cols-2">
					<div
						className={cn(
							"relative h-136",
							mobilePane === "preview" && "hidden lg:block",
						)}
					>
						<textarea
							id="post-content"
							value={content}
							onChange={(event) => setContent(event.target.value)}
							rows={24}
							spellCheck={false}
							className={cn(
								inputClass,
								"h-full resize-none overflow-y-auto pb-8 font-mono text-[0.82rem] leading-7",
							)}
							placeholder="# 标题&#10;&#10;开始写 Markdown 正文…"
						/>
						<p className="pointer-events-none absolute right-3 bottom-2 font-mono text-[0.68rem] text-(--ink-soft)">
							{content.length} chars
						</p>
					</div>
					<div
						className={cn(
							"relative h-136 overflow-y-auto overscroll-contain rounded-xl border border-(--line) bg-(--chip-bg) p-4",
							mobilePane === "edit" && "hidden lg:block",
						)}
					>
						{previewRendering && (
							<div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-(--line) bg-(--bg)/60 px-2.5 py-1 font-mono text-[0.68rem] text-(--ink-soft)">
								<Loader2
									size={12}
									className="animate-spin"
									aria-hidden="true"
								/>
								{m.editor_preview_rendering()}
							</div>
						)}
						{previewError && (
							<p className="text-xs text-red-300">{previewError}</p>
						)}
						{previewHtml ? (
							<MarkdownContent html={previewHtml} />
						) : (
							<p className="text-sm text-(--ink-soft)">
								{m.editor_preview_empty()}
							</p>
						)}
					</div>
				</div>
			</Card>
		</div>
	);
}
