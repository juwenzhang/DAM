import { ImagePlus, Loader2, Upload } from "lucide-react";
import type { ChangeEvent, CSSProperties, DragEvent, FormEvent } from "react";
import { useState } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { useLocale, useM } from "#/lib/locale";
import {
	PHOTO_ACCENT_COLORS,
	PHOTO_ACCENTS,
	PHOTO_LAYOUTS,
	type PhotoAccent,
	type PhotoLayout,
	type PhotoWallItemView,
	photoLocalizedText,
	splitPhotoTags,
} from "#/modules/photos/domain/photo";
import { compressPhotoToDataUrl } from "#/modules/photos/web/compress-photo";
import { createPhotoFn, updatePhotoFn } from "#/modules/photos/web/functions";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

export interface PhotoWallEditorProps {
	mode: "create" | "edit";
	item?: PhotoWallItemView | null;
	onClose: () => void;
	onSaved: () => void | Promise<void>;
}

export function PhotoWallEditor({
	mode,
	item,
	onClose,
	onSaved,
}: PhotoWallEditorProps) {
	const m = useM();
	const locale = useLocale();
	const initialTitle = item?.title ?? "";
	const [title, setTitle] = useState(initialTitle);
	const [titleEn, setTitleEn] = useState(item?.titleEn ?? "");
	const [caption, setCaption] = useState(item?.caption ?? "");
	const [captionEn, setCaptionEn] = useState(item?.captionEn ?? "");
	const [takenAt, setTakenAt] = useState(item?.takenAt ?? "");
	const [location, setLocation] = useState(item?.location ?? "");
	const [locationEn, setLocationEn] = useState(item?.locationEn ?? "");
	const [tagsText, setTagsText] = useState(item?.tags.join("，") ?? "");
	const [layout, setLayout] = useState<PhotoLayout>(item?.layout ?? "auto");
	const [accent, setAccent] = useState<PhotoAccent>(item?.accent ?? "sakura");
	const [pinned, setPinned] = useState(item?.pinned ?? false);
	const [visible, setVisible] = useState(item?.visible ?? true);
	const [imageDataUrl, setImageDataUrl] = useState<string | null>(null);
	const [fileName, setFileName] = useState<string | null>(null);
	const [previewUrl, setPreviewUrl] = useState<string | null>(
		item?.thumbUrl ?? null,
	);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [processing, setProcessing] = useState(false);
	const accentColor = PHOTO_ACCENT_COLORS[accent];
	const previewTitle =
		photoLocalizedText(locale, title, titleEn) || m.photos_untitled();
	const layoutLabel = (value: PhotoLayout) => {
		switch (value) {
			case "square":
				return m.photos_layout_square();
			case "wide":
				return m.photos_layout_wide();
			case "tall":
				return m.photos_layout_tall();
			default:
				return m.photos_layout_auto();
		}
	};
	const accentLabel = (value: PhotoAccent) => {
		switch (value) {
			case "butter":
				return m.photos_accent_butter();
			case "mint":
				return m.photos_accent_mint();
			case "sky":
				return m.photos_accent_sky();
			case "lilac":
				return m.photos_accent_lilac();
			default:
				return m.photos_accent_sakura();
		}
	};

	const resolveErrorMessage = (cause: unknown, fallback: string) => {
		let raw = "";
		if (cause instanceof Error) raw = cause.message;
		else if (typeof cause === "string") raw = cause;
		else if (cause && typeof cause === "object" && "message" in cause) {
			const value = (cause as { message?: unknown }).message;
			if (typeof value === "string") raw = value;
		}
		const message = raw.trim();
		if (!message) return fallback;
		if (/request entity too large|payload too large|413/i.test(message)) {
			return m.photos_form_upload_error_size();
		}
		return message;
	};

	const handleFile = async (file: File | undefined) => {
		setError(null);
		if (!file) return;
		if (!/^image\/(webp|png|jpeg)$/i.test(file.type)) {
			setError(m.photos_form_upload_error_type());
			return;
		}
		if (file.size > MAX_PHOTO_BYTES) {
			setError(m.photos_form_upload_error_size());
			return;
		}
		setProcessing(true);
		setImageDataUrl(null);
		setPreviewUrl(null);
		setFileName(null);
		try {
			const dataUrl = await compressPhotoToDataUrl(file);
			setImageDataUrl(dataUrl);
			setPreviewUrl(dataUrl);
			setFileName(file.name);
		} catch (cause) {
			console.error("[photos] 处理照片失败：", cause);
			setError(
				resolveErrorMessage(cause, m.photos_form_upload_error_process()),
			);
		} finally {
			setProcessing(false);
		}
	};

	const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
		void handleFile(event.target.files?.[0]);
	};

	const handleDrop = (event: DragEvent<HTMLDivElement>) => {
		event.preventDefault();
		void handleFile(event.dataTransfer.files?.[0]);
	};

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (saving || processing) return;
		setError(null);
		if (mode === "create" && !imageDataUrl) {
			setError(m.photos_form_image_required());
			return;
		}
		setSaving(true);
		try {
			const payload = {
				title,
				titleEn,
				caption,
				captionEn,
				alt: item?.alt ?? "",
				altEn: item?.altEn ?? "",
				takenAt,
				location,
				locationEn,
				tags: splitPhotoTags(tagsText),
				layout,
				accent,
				pinned,
				visible,
			};
			if (mode === "create") {
				await createPhotoFn({
					data: {
						...payload,
						dataUrl: imageDataUrl,
						fileName,
					},
				});
			} else if (item) {
				await updatePhotoFn({ data: { id: item.id, photo: payload } });
			}
			await onSaved();
		} catch (cause) {
			console.error("[photos] 保存照片失败：", cause);
			setError(resolveErrorMessage(cause, m.photos_form_save_error()));
		} finally {
			setSaving(false);
		}
	};

	return (
		<Dialog open onOpenChange={(open) => !open && !saving && onClose()}>
			<DialogContent className="max-h-[92vh] w-[min(94vw,820px)] max-w-none overflow-y-auto rounded-2xl p-6">
				<DialogTitle className="display-title text-xl font-bold text-(--ink)">
					{mode === "create"
						? m.photos_editor_create_title()
						: m.photos_editor_edit_title()}
				</DialogTitle>
				<DialogDescription className="mt-1.5 text-sm text-(--ink-soft)">
					{m.photos_editor_desc()}
				</DialogDescription>

				<form className="mt-5 space-y-5" onSubmit={handleSubmit}>
					<div>
						<p className="mb-2 font-mono text-[11px] text-(--ink-soft)">
							{m.photos_form_image()}
						</p>
						{/* biome-ignore lint/a11y/noStaticElementInteractions: drop zone delegates file selection to its nested file input */}
						<div
							onDragOver={(event) => event.preventDefault()}
							onDrop={handleDrop}
							className="flex flex-col gap-4 rounded-2xl border border-dashed border-(--line-strong) bg-(--chip-bg)/50 p-4 sm:flex-row sm:items-center"
						>
							<div
								className="photo-editor-preview"
								style={{ "--photo-accent": accentColor } as CSSProperties}
							>
								<span aria-hidden="true" className="photo-tape" />
								{previewUrl ? (
									<img
										src={previewUrl}
										alt={previewTitle}
										className="h-full w-full object-cover"
									/>
								) : (
									<div className="flex h-full w-full items-center justify-center text-(--ink-soft)">
										<ImagePlus size={28} aria-hidden="true" />
									</div>
								)}
							</div>
							<div className="flex-1 space-y-2">
								{mode === "create" ? (
									<>
										<input
											id="photo-wall-upload-input"
											type="file"
											accept="image/webp,image/png,image/jpeg"
											className="sr-only"
											onChange={handleInputChange}
										/>
										<label
											htmlFor="photo-wall-upload-input"
											className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-(--line) bg-(--void-soft)/60 px-3 py-1.5 text-xs text-(--ink) transition-colors hover:border-(--sakura)"
										>
											<Upload size={14} aria-hidden="true" />
											{previewUrl
												? m.photos_form_change_image()
												: m.photos_form_choose_image()}
										</label>
										<p className="text-[11px] text-(--ink-soft)">
											{m.photos_form_image_hint()}
										</p>
									</>
								) : (
									<p className="text-[11px] text-(--ink-soft)">
										{m.photos_form_image_fixed()}
									</p>
								)}
								<p className="font-[Kalam] text-sm text-(--ink-soft)">
									{m.photos_editor_preview()}：{previewTitle}
								</p>
							</div>
						</div>
					</div>

					<div className="grid gap-3 sm:grid-cols-2">
						<label className="space-y-1.5">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_title()}
							</span>
							<input
								className={inputClass}
								value={title}
								onChange={(event) => setTitle(event.target.value)}
								placeholder={m.photos_form_title_placeholder()}
								maxLength={120}
							/>
						</label>
						<label className="space-y-1.5">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_title_en()}
							</span>
							<input
								className={inputClass}
								value={titleEn}
								onChange={(event) => setTitleEn(event.target.value)}
								placeholder={m.photos_form_title_placeholder()}
								maxLength={120}
							/>
						</label>
						<label className="space-y-1.5 sm:col-span-2">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_caption()}
							</span>
							<textarea
								className={`${inputClass} min-h-[76px] resize-y`}
								value={caption}
								onChange={(event) => setCaption(event.target.value)}
								placeholder={m.photos_form_caption_placeholder()}
								maxLength={500}
							/>
						</label>
						<label className="space-y-1.5 sm:col-span-2">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_caption_en()}
							</span>
							<textarea
								className={`${inputClass} min-h-[60px] resize-y`}
								value={captionEn}
								onChange={(event) => setCaptionEn(event.target.value)}
								placeholder={m.photos_form_caption_placeholder()}
								maxLength={500}
							/>
						</label>
						<label className="space-y-1.5">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_taken_at()}
							</span>
							<input
								className={inputClass}
								value={takenAt}
								onChange={(event) => setTakenAt(event.target.value)}
								placeholder={m.photos_form_taken_at_placeholder()}
								maxLength={10}
							/>
						</label>
						<label className="space-y-1.5">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_location()}
							</span>
							<input
								className={inputClass}
								value={location}
								onChange={(event) => setLocation(event.target.value)}
								placeholder={m.photos_form_location_placeholder()}
								maxLength={120}
							/>
						</label>
						<label className="space-y-1.5">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_location_en()}
							</span>
							<input
								className={inputClass}
								value={locationEn}
								onChange={(event) => setLocationEn(event.target.value)}
								placeholder={m.photos_form_location_placeholder()}
								maxLength={120}
							/>
						</label>
						<label className="space-y-1.5">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_tags()}
							</span>
							<input
								className={inputClass}
								value={tagsText}
								onChange={(event) => setTagsText(event.target.value)}
								placeholder={m.photos_form_tags_placeholder()}
							/>
							<span className="block text-[10px] text-(--ink-soft)">
								{m.photos_form_tags_hint()}
							</span>
						</label>
					</div>

					<div className="grid gap-4 sm:grid-cols-2">
						<label className="space-y-1.5">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_layout()}
							</span>
							<select
								className={inputClass}
								value={layout}
								onChange={(event) =>
									setLayout(event.target.value as PhotoLayout)
								}
							>
								{PHOTO_LAYOUTS.map((value) => (
									<option key={value} value={value}>
										{layoutLabel(value)}
									</option>
								))}
							</select>
						</label>
						<div className="space-y-2">
							<span className="font-mono text-[11px] text-(--ink-soft)">
								{m.photos_form_accent()}
							</span>
							<div className="flex flex-wrap items-center gap-2">
								{PHOTO_ACCENTS.map((value) => (
									<button
										key={value}
										type="button"
										aria-label={accentLabel(value)}
										aria-pressed={accent === value}
										className={`size-7 rounded-full border-2 transition-transform hover:scale-110 ${
											accent === value
												? "border-(--ink) scale-110"
												: "border-transparent"
										}`}
										style={{ backgroundColor: PHOTO_ACCENT_COLORS[value] }}
										onClick={() => setAccent(value)}
									/>
								))}
							</div>
						</div>
					</div>

					<div className="flex flex-wrap items-center gap-5">
						<label className="flex items-center gap-2 text-sm text-(--ink)">
							<input
								type="checkbox"
								checked={pinned}
								onChange={(event) => setPinned(event.target.checked)}
								style={{ accentColor: "var(--sakura)" }}
							/>
							{m.photos_form_pinned()}
						</label>
						<label className="flex items-center gap-2 text-sm text-(--ink)">
							<input
								type="checkbox"
								checked={visible}
								onChange={(event) => setVisible(event.target.checked)}
								style={{ accentColor: "var(--sakura)" }}
							/>
							{m.photos_form_visible()}
						</label>
					</div>

					{error && (
						<p
							role="alert"
							className="rounded-xl border border-(--sakura-deep)/50 bg-(--sakura)/10 px-3 py-2 text-xs text-(--sakura)"
						>
							{error}
						</p>
					)}

					<div className="flex justify-end gap-2 pt-1">
						<Button
							type="button"
							variant="outline"
							size="sm"
							disabled={saving || processing}
							onClick={onClose}
						>
							{m.photos_form_cancel()}
						</Button>
						<Button type="submit" size="sm" disabled={saving || processing}>
							{(saving || processing) && (
								<Loader2
									size={14}
									className="animate-spin"
									aria-hidden="true"
								/>
							)}
							{processing
								? m.photos_form_processing()
								: saving
									? m.photos_form_saving()
									: m.photos_form_save()}
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}
