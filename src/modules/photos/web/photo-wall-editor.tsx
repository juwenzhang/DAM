import {
	ChevronLeft,
	ChevronRight,
	ImagePlus,
	Loader2,
	Upload,
	X,
} from "lucide-react";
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
	PHOTO_SET_MAX_ITEMS,
	type PhotoAccent,
	type PhotoLayout,
	type PhotoSetView,
	type PhotoWallItemView,
	photoLocalizedText,
	splitPhotoTags,
} from "#/modules/photos/domain/photo";
import { compressPhotoToDataUrl } from "#/modules/photos/web/compress-photo";
import {
	addPhotoSetItemFn,
	createPhotoFn,
	createPhotoSetFn,
	deletePhotoSetFn,
	reorderPhotoSetItemsFn,
	updatePhotoFn,
	updatePhotoSetFn,
} from "#/modules/photos/web/functions";

const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

interface EditorPhoto {
	key: string;
	fileName: string;
	dataUrl: string;
	previewUrl: string;
}

export interface PhotoWallEditorProps {
	mode: "create" | "edit" | "edit-set";
	item?: PhotoWallItemView | null;
	photoSet?: PhotoSetView | null;
	setItems?: PhotoWallItemView[];
	onClose: () => void;
	onSaved: () => void | Promise<void>;
}

export function PhotoWallEditor({
	mode,
	item,
	photoSet,
	setItems = [],
	onClose,
	onSaved,
}: PhotoWallEditorProps) {
	const m = useM();
	const locale = useLocale();
	const isSetEdit = mode === "edit-set";
	const metaSource = isSetEdit ? photoSet : item;
	const [title, setTitle] = useState(metaSource?.title ?? "");
	const [titleEn, setTitleEn] = useState(metaSource?.titleEn ?? "");
	const [caption, setCaption] = useState(metaSource?.caption ?? "");
	const [captionEn, setCaptionEn] = useState(metaSource?.captionEn ?? "");
	const [takenAt, setTakenAt] = useState(metaSource?.takenAt ?? "");
	const [location, setLocation] = useState(metaSource?.location ?? "");
	const [locationEn, setLocationEn] = useState(metaSource?.locationEn ?? "");
	const [tagsText, setTagsText] = useState((metaSource?.tags ?? []).join("，"));
	const [layout, setLayout] = useState<PhotoLayout>(item?.layout ?? "auto");
	const [accent, setAccent] = useState<PhotoAccent>(
		metaSource?.accent ?? "sakura",
	);
	const [pinned, setPinned] = useState(metaSource?.pinned ?? false);
	const [visible, setVisible] = useState(metaSource?.visible ?? true);
	const [photos, setPhotos] = useState<EditorPhoto[]>([]);
	const [orderItems, setOrderItems] = useState<PhotoWallItemView[]>(setItems);
	const [error, setError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [processing, setProcessing] = useState(false);
	const [progress, setProgress] = useState<{
		current: number;
		total: number;
	} | null>(null);
	const accentColor = PHOTO_ACCENT_COLORS[accent];
	const previewTitle =
		photoLocalizedText(locale, title, titleEn) || m.photos_untitled();
	const isSetCreate = mode === "create" && photos.length > 1;
	const isSetMode = isSetCreate || isSetEdit;
	const showLayout = !isSetMode;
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

	const moveEditorPhoto = (index: number, direction: -1 | 1) => {
		setPhotos((current) => {
			const target = index + direction;
			if (target < 0 || target >= current.length) return current;
			const next = [...current];
			const from = next[index];
			const to = next[target];
			if (!from || !to) return current;
			next[index] = to;
			next[target] = from;
			return next;
		});
	};

	const moveOrderItem = (index: number, direction: -1 | 1) => {
		setOrderItems((current) => {
			const target = index + direction;
			if (target < 0 || target >= current.length) return current;
			const next = [...current];
			const from = next[index];
			const to = next[target];
			if (!from || !to) return current;
			next[index] = to;
			next[target] = from;
			return next;
		});
	};

	const handleFiles = async (fileList: FileList | File[]) => {
		setError(null);
		const files = Array.from(fileList);
		if (files.length === 0) return;
		for (const file of files) {
			if (!/^image\/(webp|png|jpeg)$/i.test(file.type)) {
				setError(m.photos_form_upload_error_type());
				return;
			}
			if (file.size > MAX_PHOTO_BYTES) {
				setError(m.photos_form_upload_error_size());
				return;
			}
		}
		if (files.length > PHOTO_SET_MAX_ITEMS) {
			setError(m.photos_form_set_too_many());
			return;
		}
		setProcessing(true);
		setPhotos([]);
		try {
			const next: EditorPhoto[] = [];
			for (let index = 0; index < files.length; index += 1) {
				const file = files[index];
				if (!file) continue;
				const dataUrl = await compressPhotoToDataUrl(file);
				next.push({
					key: `${file.name}-${file.size}-${index}`,
					fileName: file.name,
					dataUrl,
					previewUrl: dataUrl,
				});
			}
			setPhotos(next);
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
		void handleFiles(event.target.files ?? []);
		event.target.value = "";
	};

	const handleDrop = (event: DragEvent<HTMLDivElement>) => {
		event.preventDefault();
		if (mode === "create") void handleFiles(event.dataTransfer.files);
	};

	const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (saving || processing) return;
		setError(null);
		if (mode === "create" && photos.length === 0) {
			setError(m.photos_form_image_required());
			return;
		}
		setSaving(true);
		setProgress(null);
		try {
			const sharedPayload = {
				title,
				titleEn,
				caption,
				captionEn,
				takenAt,
				location,
				locationEn,
				tags: splitPhotoTags(tagsText),
				accent,
				pinned,
				visible,
			};
			const photoPayload = {
				...sharedPayload,
				alt: item?.alt ?? "",
				altEn: item?.altEn ?? "",
				layout,
			};
			if (isSetEdit && photoSet) {
				await updatePhotoSetFn({
					data: { id: photoSet.id, photoSet: sharedPayload },
				});
				const originalOrder = setItems.map((entry) => entry.id).join(",");
				const nextOrder = orderItems.map((entry) => entry.id).join(",");
				if (originalOrder !== nextOrder) {
					await reorderPhotoSetItemsFn({
						data: {
							setId: photoSet.id,
							ids: orderItems.map((entry) => entry.id),
						},
					});
				}
			} else if (mode === "edit" && item) {
				await updatePhotoFn({
					data: { id: item.id, photo: photoPayload },
				});
			} else if (photos.length === 1 && photos[0]) {
				await createPhotoFn({
					data: {
						...photoPayload,
						dataUrl: photos[0].dataUrl,
						fileName: photos[0].fileName,
					},
				});
			} else if (photos.length > 1) {
				const createdSet = await createPhotoSetFn({ data: sharedPayload });
				try {
					for (let index = 0; index < photos.length; index += 1) {
						const photo = photos[index];
						if (!photo) continue;
						setProgress({ current: index + 1, total: photos.length });
						await addPhotoSetItemFn({
							data: {
								setId: createdSet.id,
								dataUrl: photo.dataUrl,
								fileName: photo.fileName,
								sortOrder: index,
							},
						});
					}
				} catch (uploadError) {
					try {
						await deletePhotoSetFn({ data: { id: createdSet.id } });
					} catch (rollbackError) {
						console.error("[photos] 回滚照片集失败：", rollbackError);
					}
					throw uploadError;
				}
			}
			await onSaved();
		} catch (cause) {
			console.error("[photos] 保存照片失败：", cause);
			setError(resolveErrorMessage(cause, m.photos_form_save_error()));
		} finally {
			setSaving(false);
			setProgress(null);
		}
	};

	const dialogTitle = isSetEdit
		? m.photos_editor_edit_set_title()
		: mode === "edit"
			? m.photos_editor_edit_title()
			: isSetCreate
				? m.photos_editor_create_set_title()
				: m.photos_editor_create_title();
	const submitLabel = processing
		? m.photos_form_processing()
		: saving
			? progress
				? m.photos_form_uploading(progress)
				: m.photos_form_saving()
			: isSetMode
				? m.photos_form_save_set()
				: m.photos_form_save();
	const busy = saving || processing;

	return (
		<Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
			<DialogContent className="max-h-[92vh] w-[min(94vw,820px)] max-w-none overflow-y-auto rounded-2xl p-6">
				<DialogTitle className="display-title text-xl font-bold text-(--ink)">
					{dialogTitle}
				</DialogTitle>
				<DialogDescription className="mt-1.5 text-sm text-(--ink-soft)">
					{isSetMode ? m.photos_editor_desc_set() : m.photos_editor_desc()}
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
							className="flex flex-col gap-4 rounded-2xl border border-dashed border-(--line-strong) bg-(--chip-bg)/50 p-4 sm:flex-row sm:items-start"
						>
							<div className="w-full shrink-0 sm:w-auto">
								{mode === "create" && photos.length > 1 ? (
									<div className="grid w-full max-w-[220px] grid-cols-3 gap-1.5">
										{photos.map((photo, index) => (
											<div
												key={photo.key}
												className="relative aspect-square overflow-hidden rounded-lg border border-(--line) bg-(--void-soft)"
											>
												<img
													src={photo.previewUrl}
													alt={previewTitle}
													className="h-full w-full object-cover"
												/>
												<button
													type="button"
													aria-label={m.photos_form_remove_photo()}
													disabled={busy}
													onClick={() =>
														setPhotos((current) =>
															current.filter(
																(entry) => entry.key !== photo.key,
															),
														)
													}
													className="absolute top-1 right-1 flex size-5 items-center justify-center rounded-full bg-black/60 text-white outline-none hover:bg-black/80 focus-visible:ring-2 focus-visible:ring-(--sakura)"
												>
													<X size={11} aria-hidden="true" />
												</button>
												<div className="absolute bottom-1 left-1 right-1 flex items-center justify-between">
													<button
														type="button"
														aria-label={m.photos_form_move_photo_left()}
														disabled={busy || index === 0}
														onClick={() => moveEditorPhoto(index, -1)}
														className="flex size-5 items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
													>
														<ChevronLeft size={11} aria-hidden="true" />
													</button>
													<button
														type="button"
														aria-label={m.photos_form_move_photo_right()}
														disabled={busy || index === photos.length - 1}
														onClick={() => moveEditorPhoto(index, 1)}
														className="flex size-5 items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
													>
														<ChevronRight size={11} aria-hidden="true" />
													</button>
												</div>
											</div>
										))}
									</div>
								) : isSetEdit ? (
									<div className="grid w-full max-w-[220px] grid-cols-3 gap-1.5">
										{orderItems.map((entry, index) => (
											<div
												key={entry.id}
												className="relative aspect-square overflow-hidden rounded-lg border border-(--line) bg-(--void-soft)"
											>
												<img
													src={entry.thumbUrl}
													alt={previewTitle}
													className="h-full w-full object-cover"
												/>
												<div className="absolute bottom-1 left-1 right-1 flex items-center justify-between">
													<button
														type="button"
														aria-label={m.photos_form_move_photo_left()}
														disabled={busy || index === 0}
														onClick={() => moveOrderItem(index, -1)}
														className="flex size-5 items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
													>
														<ChevronLeft size={11} aria-hidden="true" />
													</button>
													<button
														type="button"
														aria-label={m.photos_form_move_photo_right()}
														disabled={busy || index === orderItems.length - 1}
														onClick={() => moveOrderItem(index, 1)}
														className="flex size-5 items-center justify-center rounded-full bg-black/60 text-white disabled:opacity-30"
													>
														<ChevronRight size={11} aria-hidden="true" />
													</button>
												</div>
											</div>
										))}
									</div>
								) : (
									<div
										className="photo-editor-preview"
										style={{ "--photo-accent": accentColor } as CSSProperties}
									>
										<span aria-hidden="true" className="photo-tape" />
										{photos[0]?.previewUrl || item?.thumbUrl ? (
											<img
												src={photos[0]?.previewUrl ?? item?.thumbUrl ?? ""}
												alt={previewTitle}
												className="h-full w-full object-cover"
											/>
										) : (
											<div className="flex h-full w-full items-center justify-center text-(--ink-soft)">
												<ImagePlus size={28} aria-hidden="true" />
											</div>
										)}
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
											multiple
											disabled={busy}
											className="sr-only"
											onChange={handleInputChange}
										/>
										<label
											htmlFor="photo-wall-upload-input"
											className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-(--line) bg-(--void-soft)/60 px-3 py-1.5 text-xs text-(--ink) transition-colors hover:border-(--sakura)"
										>
											<Upload size={14} aria-hidden="true" />
											{photos.length > 0
												? m.photos_form_change_images()
												: m.photos_form_choose_images()}
										</label>
										<p className="text-[11px] text-(--ink-soft)">
											{m.photos_form_image_hint()}
										</p>
										<p className="text-[11px] text-(--ink-soft)">
											{m.photos_form_set_hint()}
										</p>
									</>
								) : (
									<p className="text-[11px] text-(--ink-soft)">
										{isSetEdit
											? m.photos_form_set_items_fixed()
											: m.photos_form_image_fixed()}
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
								maxLength={isSetMode ? 1000 : 500}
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
								maxLength={isSetMode ? 1000 : 500}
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
						{showLayout && (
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
						)}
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
							disabled={busy}
							onClick={onClose}
						>
							{m.photos_form_cancel()}
						</Button>
						<Button type="submit" size="sm" disabled={busy}>
							{busy && (
								<Loader2
									size={14}
									className="animate-spin"
									aria-hidden="true"
								/>
							)}
							{submitLabel}
						</Button>
					</div>
				</form>
			</DialogContent>
		</Dialog>
	);
}
