import { Link, useNavigate, useRouter } from "@tanstack/react-router";
import { ArrowLeft, FileUp, Loader2, Save, Send, Sparkles } from "lucide-react";
import { useRef, useState } from "react";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import { parseMarkdownImportFn, savePostFn } from "./admin.functions";
import type { PostEditorInput } from "./publish.server";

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
	const [date, setDate] = useState(
		initial?.date ?? new Date().toISOString().slice(0, 10),
	);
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

	const coverPreview =
		initialCoverUrl && coverImage === (initial?.coverImage ?? "")
			? initialCoverUrl
			: coverImage && /^https?:/i.test(coverImage)
				? coverImage
				: "";

	const buildPayload = (status: "draft" | "published"): PostEditorInput => ({
		slug: slug.trim().toLowerCase(),
		title: title.trim(),
		titleEn: titleEn.trim() || undefined,
		description: description.trim(),
		descriptionEn: descriptionEn.trim() || undefined,
		date: date.trim(),
		tags: tagsInput
			.split(/[,，\s]+/)
			.map((tag) => tag.trim().toLowerCase())
			.filter(Boolean),
		coverImage: coverImage.trim() || undefined,
		coverPrompt: coverPrompt.trim() || undefined,
		status,
		content,
	});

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
			const result = await savePostFn({ data: buildPayload(status) });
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

						<div>
							<label
								htmlFor="post-content"
								className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
							>
								{m.editor_field_content()}
							</label>
							<textarea
								id="post-content"
								value={content}
								onChange={(event) => setContent(event.target.value)}
								rows={22}
								spellCheck={false}
								className={cn(
									inputClass,
									"min-h-[26rem] font-mono text-[0.82rem] leading-7",
								)}
								placeholder="# 标题&#10;&#10;开始写 Markdown 正文…"
							/>
							<p className="mt-2 text-xs text-(--ink-soft)">
								{m.editor_field_content_hint()}
							</p>
						</div>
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
						{coverPreview && (
							<img
								src={coverPreview}
								alt=""
								className="mt-4 aspect-[1200/630] w-full rounded-xl border border-(--line) object-cover"
							/>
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
							<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
								{m.editor_field_cover_hint()}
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
		</div>
	);
}
