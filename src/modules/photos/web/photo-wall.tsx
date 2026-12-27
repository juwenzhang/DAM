import { useRouter } from "@tanstack/react-router";
import {
	Check,
	Dices,
	ImagePlus,
	Plus,
	Settings2,
	Sparkles,
} from "lucide-react";
import { type CSSProperties, useEffect, useMemo, useState } from "react";
import { Button } from "#/components/ui/button";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import {
	type PhotoSetView,
	type PhotoWallEntryView,
	type PhotoWallItemView,
	photoYear,
} from "#/modules/photos/domain/photo";
import {
	deletePhotoFn,
	deletePhotoSetFn,
	reorderPhotoWallEntriesFn,
	updatePhotoFn,
	updatePhotoSetFn,
} from "./functions";
import { PhotoWallCard } from "./photo-wall-card";
import { PhotoWallEditor } from "./photo-wall-editor";
import { PhotoWallLightbox } from "./photo-wall-lightbox";
import { PhotoWallSetCard } from "./photo-wall-set-card";

export interface PhotoWallProps {
	entries: PhotoWallEntryView[];
	adminEntries: PhotoWallEntryView[];
	canEdit: boolean;
}

type EditorState =
	| { mode: "create" }
	| { mode: "edit"; item: PhotoWallItemView }
	| { mode: "edit-set"; set: PhotoSetView; items: PhotoWallItemView[] }
	| null;

type LightboxTarget =
	| { kind: "photo"; id: string }
	| { kind: "set"; setId: string; index: number }
	| null;

function entryKey(entry: PhotoWallEntryView): string {
	return entry.kind === "photo"
		? `photo:${entry.item.id}`
		: `set:${entry.set.id}`;
}

function entryRef(entry: PhotoWallEntryView): {
	kind: "photo" | "set";
	id: string;
} {
	return entry.kind === "photo"
		? { kind: "photo", id: entry.item.id }
		: { kind: "set", id: entry.set.id };
}

function entryTags(entry: PhotoWallEntryView): string[] {
	return entry.kind === "photo" ? entry.item.tags : entry.set.tags;
}

function entryTakenAt(entry: PhotoWallEntryView): string {
	return entry.kind === "photo" ? entry.item.takenAt : entry.set.takenAt;
}

function metadataPayload(
	item: PhotoWallItemView,
	overrides: Partial<Pick<PhotoWallItemView, "visible" | "pinned">> = {},
) {
	return {
		title: item.title,
		titleEn: item.titleEn,
		caption: item.caption,
		captionEn: item.captionEn,
		alt: item.alt,
		altEn: item.altEn,
		takenAt: item.takenAt,
		location: item.location,
		locationEn: item.locationEn,
		tags: item.tags,
		layout: item.layout,
		accent: item.accent,
		pinned: item.pinned,
		visible: item.visible,
		...overrides,
	};
}

function setMetadataPayload(
	set: PhotoSetView,
	overrides: Partial<Pick<PhotoSetView, "visible" | "pinned">> = {},
) {
	return {
		title: set.title,
		titleEn: set.titleEn,
		caption: set.caption,
		captionEn: set.captionEn,
		takenAt: set.takenAt,
		location: set.location,
		locationEn: set.locationEn,
		tags: set.tags,
		accent: set.accent,
		pinned: set.pinned,
		visible: set.visible,
		...overrides,
	};
}

const chipClass = (active: boolean) =>
	cn(
		"rounded-full border px-3 py-1 font-mono text-[11px] transition-colors",
		active
			? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
			: "border-transparent text-(--ink-soft) hover:text-(--ink)",
	);

export function PhotoWall({ entries, adminEntries, canEdit }: PhotoWallProps) {
	const m = useM();
	const router = useRouter();
	const [activeTag, setActiveTag] = useState("all");
	const [activeYear, setActiveYear] = useState("all");
	const [manageMode, setManageMode] = useState(false);
	const [lightboxTarget, setLightboxTarget] = useState<LightboxTarget>(null);
	const [editor, setEditor] = useState<EditorState>(null);
	const [busyKey, setBusyKey] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);

	const source = manageMode && canEdit ? adminEntries : entries;
	const availableTags = useMemo(
		() => Array.from(new Set(source.flatMap((entry) => entryTags(entry)))),
		[source],
	);
	const availableYears = useMemo(
		() =>
			Array.from(
				new Set(
					source.map((entry) => photoYear(entryTakenAt(entry))).filter(Boolean),
				),
			).sort((a, b) => b.localeCompare(a)),
		[source],
	);
	const effectiveTag =
		activeTag !== "all" && availableTags.includes(activeTag)
			? activeTag
			: "all";
	const effectiveYear =
		activeYear !== "all" && availableYears.includes(activeYear)
			? activeYear
			: "all";

	const filtered = useMemo(() => {
		return source.filter((entry) => {
			if (effectiveTag !== "all") {
				const tag = effectiveTag.toLowerCase();
				if (!entryTags(entry).some((value) => value.toLowerCase() === tag)) {
					return false;
				}
			}
			if (
				effectiveYear !== "all" &&
				photoYear(entryTakenAt(entry)) !== effectiveYear
			) {
				return false;
			}
			return true;
		});
	}, [source, effectiveTag, effectiveYear]);

	const standalonePhotos = useMemo(
		() =>
			filtered
				.filter((entry) => entry.kind === "photo")
				.map((entry) => (entry.kind === "photo" ? entry.item : null))
				.filter((item): item is PhotoWallItemView => Boolean(item)),
		[filtered],
	);

	const filteredPhotoCount = useMemo(
		() =>
			filtered.reduce(
				(total, entry) =>
					total + (entry.kind === "set" ? entry.items.length : 1),
				0,
			),
		[filtered],
	);

	useEffect(() => {
		if (!lightboxTarget) return;
		if (lightboxTarget.kind === "photo") {
			if (!standalonePhotos.some((item) => item.id === lightboxTarget.id)) {
				setLightboxTarget(null);
			}
			return;
		}
		const entry = filtered.find(
			(candidate) =>
				candidate.kind === "set" && candidate.set.id === lightboxTarget.setId,
		);
		if (!entry || entry.kind !== "set" || entry.items.length === 0) {
			setLightboxTarget(null);
			return;
		}
		if (lightboxTarget.index >= entry.items.length) {
			setLightboxTarget({ ...lightboxTarget, index: 0 });
		}
	}, [lightboxTarget, filtered, standalonePhotos]);

	const handleSaved = async () => {
		setEditor(null);
		setActionError(null);
		await router.invalidate();
	};

	const handleDeletePhoto = async (item: PhotoWallItemView) => {
		if (
			typeof window !== "undefined" &&
			!window.confirm(m.photos_delete_confirm())
		) {
			return;
		}
		setBusyKey(`photo:${item.id}`);
		setActionError(null);
		try {
			const result = await deletePhotoFn({ data: { id: item.id } });
			if (!result.deleted) setActionError(m.photos_action_failed());
			await router.invalidate();
		} catch (cause) {
			setActionError(
				cause instanceof Error ? cause.message : m.photos_action_failed(),
			);
		} finally {
			setBusyKey(null);
		}
	};

	const handleDeleteSet = async (set: PhotoSetView) => {
		if (
			typeof window !== "undefined" &&
			!window.confirm(m.photos_delete_set_confirm())
		) {
			return;
		}
		setBusyKey(`set:${set.id}`);
		setActionError(null);
		try {
			const result = await deletePhotoSetFn({ data: { id: set.id } });
			if (!result.deleted) setActionError(m.photos_action_failed());
			await router.invalidate();
		} catch (cause) {
			setActionError(
				cause instanceof Error ? cause.message : m.photos_action_failed(),
			);
		} finally {
			setBusyKey(null);
		}
	};

	const handleToggleVisiblePhoto = async (item: PhotoWallItemView) => {
		setBusyKey(`photo:${item.id}`);
		setActionError(null);
		try {
			await updatePhotoFn({
				data: {
					id: item.id,
					photo: metadataPayload(item, { visible: !item.visible }),
				},
			});
			await router.invalidate();
		} catch (cause) {
			setActionError(
				cause instanceof Error ? cause.message : m.photos_action_failed(),
			);
		} finally {
			setBusyKey(null);
		}
	};

	const handleToggleVisibleSet = async (set: PhotoSetView) => {
		setBusyKey(`set:${set.id}`);
		setActionError(null);
		try {
			await updatePhotoSetFn({
				data: {
					id: set.id,
					photoSet: setMetadataPayload(set, { visible: !set.visible }),
				},
			});
			await router.invalidate();
		} catch (cause) {
			setActionError(
				cause instanceof Error ? cause.message : m.photos_action_failed(),
			);
		} finally {
			setBusyKey(null);
		}
	};

	const handleMoveEntry = async (
		entry: PhotoWallEntryView,
		peer: PhotoWallEntryView | undefined,
	) => {
		if (!peer) return;
		const keys = adminEntries.map(entryKey);
		const from = keys.indexOf(entryKey(entry));
		const to = keys.indexOf(entryKey(peer));
		if (from < 0 || to < 0) return;
		const swapped = [...adminEntries];
		const fromEntry = swapped[from];
		const toEntry = swapped[to];
		if (!fromEntry || !toEntry) return;
		swapped[from] = toEntry;
		swapped[to] = fromEntry;
		setBusyKey(entryKey(entry));
		setActionError(null);
		try {
			const result = await reorderPhotoWallEntriesFn({
				data: { entries: swapped.map(entryRef) },
			});
			if (!result.reordered) setActionError(m.photos_action_failed());
			await router.invalidate();
		} catch (cause) {
			setActionError(
				cause instanceof Error ? cause.message : m.photos_action_failed(),
			);
		} finally {
			setBusyKey(null);
		}
	};

	const handleRandom = () => {
		if (filtered.length === 0) return;
		const pick = filtered[Math.floor(Math.random() * filtered.length)];
		if (!pick) return;
		setLightboxTarget(
			pick.kind === "photo"
				? { kind: "photo", id: pick.item.id }
				: { kind: "set", setId: pick.set.id, index: 0 },
		);
	};

	const hasFilters = effectiveTag !== "all" || effectiveYear !== "all";

	const photoLightbox =
		lightboxTarget?.kind === "photo"
			? (() => {
					const index = standalonePhotos.findIndex(
						(item) => item.id === lightboxTarget.id,
					);
					if (index < 0) return null;
					return (
						<PhotoWallLightbox
							items={standalonePhotos}
							index={index}
							onClose={() => setLightboxTarget(null)}
							onIndexChange={(nextIndex) => {
								const next = standalonePhotos[nextIndex];
								if (next) setLightboxTarget({ kind: "photo", id: next.id });
							}}
							canEdit={canEdit}
							onEdit={(item) => {
								setLightboxTarget(null);
								setEditor({ mode: "edit", item });
							}}
						/>
					);
				})()
			: null;

	const setLightbox =
		lightboxTarget?.kind === "set"
			? (() => {
					const entry = filtered.find(
						(candidate) =>
							candidate.kind === "set" &&
							candidate.set.id === lightboxTarget.setId,
					);
					if (!entry || entry.kind !== "set") return null;
					const index = Math.min(lightboxTarget.index, entry.items.length - 1);
					if (index < 0) return null;
					return (
						<PhotoWallLightbox
							items={entry.items}
							index={index}
							onClose={() => setLightboxTarget(null)}
							onIndexChange={(nextIndex) =>
								setLightboxTarget({
									kind: "set",
									setId: entry.set.id,
									index: nextIndex,
								})
							}
							canEdit={canEdit}
							photoSet={entry.set}
							onEditSet={(set) => {
								setLightboxTarget(null);
								setEditor({ mode: "edit-set", set, items: entry.items });
							}}
						/>
					);
				})()
			: null;

	return (
		<section
			className="rise-in mt-8"
			style={{ animationDelay: "180ms" }}
			aria-labelledby="photo-wall-heading"
		>
			<div className="flex flex-wrap items-end justify-between gap-4">
				<div>
					<p className="island-kicker">{m.photos_kicker()}</p>
					<h2
						id="photo-wall-heading"
						className="display-title mt-2 text-2xl font-bold text-(--ink)"
					>
						{m.photos_heading()}
					</h2>
					<p className="mt-2 max-w-xl text-sm leading-relaxed text-(--ink-soft)">
						{m.photos_sub()}
					</p>
				</div>
				<div className="flex flex-wrap items-center gap-2">
					<span className="inline-flex items-center gap-1.5 rounded-full border border-(--chip-line) bg-(--chip-bg) px-3 py-1 font-mono text-[11px] text-(--sakura)">
						<Sparkles size={12} aria-hidden="true" />
						{m.photos_count({ count: filteredPhotoCount })}
					</span>
					{filtered.length > 0 && (
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={handleRandom}
						>
							<Dices size={14} aria-hidden="true" />
							{m.photos_random()}
						</Button>
					)}
					{canEdit &&
						(manageMode ? (
							<Button
								type="button"
								variant="secondary"
								size="sm"
								onClick={() => setManageMode(false)}
							>
								<Check size={14} aria-hidden="true" />
								{m.photos_manage_done()}
							</Button>
						) : (
							<Button
								type="button"
								variant="outline"
								size="sm"
								onClick={() => setManageMode(true)}
							>
								<Settings2 size={14} aria-hidden="true" />
								{m.photos_manage()}
							</Button>
						))}
				</div>
			</div>

			{manageMode && canEdit && (
				<p className="mt-4 rounded-xl border border-(--line) bg-(--chip-bg)/60 px-3 py-2 text-xs text-(--ink-soft)">
					{m.photos_manage_hint()}
				</p>
			)}

			{actionError && (
				<p
					role="alert"
					className="mt-4 rounded-xl border border-(--sakura-deep)/50 bg-(--sakura)/10 px-3 py-2 text-xs text-(--sakura)"
				>
					{actionError}
				</p>
			)}

			{(availableTags.length > 0 || availableYears.length > 1) && (
				<div className="mt-5 space-y-2">
					{availableTags.length > 0 && (
						<fieldset
							className="flex flex-wrap items-center gap-1.5 border-0 p-0"
							aria-label={m.photos_filter_tag_label()}
						>
							<button
								type="button"
								aria-pressed={effectiveTag === "all"}
								className={chipClass(effectiveTag === "all")}
								onClick={() => setActiveTag("all")}
							>
								{m.photos_filter_all()}
							</button>
							{availableTags.map((tag) => (
								<button
									key={tag}
									type="button"
									aria-pressed={effectiveTag === tag}
									className={chipClass(effectiveTag === tag)}
									onClick={() => setActiveTag(tag)}
								>
									#{tag}
								</button>
							))}
						</fieldset>
					)}
					{availableYears.length > 1 && (
						<fieldset
							className="flex flex-wrap items-center gap-1.5 border-0 p-0"
							aria-label={m.photos_filter_year_label()}
						>
							<button
								type="button"
								aria-pressed={effectiveYear === "all"}
								className={chipClass(effectiveYear === "all")}
								onClick={() => setActiveYear("all")}
							>
								{m.photos_filter_all()}
							</button>
							{availableYears.map((year) => (
								<button
									key={year}
									type="button"
									aria-pressed={effectiveYear === year}
									className={chipClass(effectiveYear === year)}
									onClick={() => setActiveYear(year)}
								>
									{year}
								</button>
							))}
						</fieldset>
					)}
				</div>
			)}

			{source.length === 0 ? (
				<div className="photo-empty mt-8">
					<div className="photo-empty-frame">
						<ImagePlus size={32} aria-hidden="true" />
					</div>
					<h3 className="display-title mt-5 text-xl font-bold text-(--ink)">
						{m.photos_empty_title()}
					</h3>
					<p className="mt-2 text-sm text-(--ink-soft)">
						{m.photos_empty_sub()}
					</p>
					{canEdit && (
						<Button
							type="button"
							className="mt-5"
							size="sm"
							onClick={() => setEditor({ mode: "create" })}
						>
							<Plus size={14} aria-hidden="true" />
							{m.photos_add()}
						</Button>
					)}
				</div>
			) : filtered.length === 0 ? (
				<div className="photo-empty mt-8">
					<div className="photo-empty-frame">
						<Dices size={30} aria-hidden="true" />
					</div>
					<h3 className="display-title mt-5 text-xl font-bold text-(--ink)">
						{m.photos_empty_filtered()}
					</h3>
					{hasFilters && (
						<Button
							type="button"
							variant="outline"
							size="sm"
							className="mt-4"
							onClick={() => {
								setActiveTag("all");
								setActiveYear("all");
							}}
						>
							{m.photos_clear_filters()}
						</Button>
					)}
				</div>
			) : (
				<div className="photo-wall-grid mt-6 grid grid-flow-dense auto-rows-[46px] grid-cols-2 gap-3 sm:auto-rows-[52px] sm:grid-cols-3 lg:auto-rows-[58px] lg:grid-cols-4">
					{canEdit && !hasFilters && (
						<article
							className="photo-card col-span-1 row-span-2"
							style={
								{
									"--photo-tilt": "-1.5deg",
									"--photo-shift": "2px",
									"--photo-delay": "0ms",
									"--photo-accent": "var(--sakura)",
								} as CSSProperties
							}
						>
							<button
								type="button"
								onClick={() => setEditor({ mode: "create" })}
								className="photo-add-tile h-full w-full"
								aria-label={m.photos_add()}
							>
								<span aria-hidden="true" className="photo-tape" />
								<Plus size={18} aria-hidden="true" />
								<span className="font-[Kalam] text-xs">
									{m.photos_add_tile()}
								</span>
							</button>
						</article>
					)}
					{filtered.map((entry, index) => {
						const prev = index > 0 ? filtered[index - 1] : undefined;
						const next =
							index < filtered.length - 1 ? filtered[index + 1] : undefined;
						if (entry.kind === "photo") {
							return (
								<PhotoWallCard
									key={entryKey(entry)}
									item={entry.item}
									index={index}
									manageMode={manageMode}
									canEdit={canEdit}
									disabled={busyKey === entryKey(entry)}
									canMoveUp={Boolean(prev)}
									canMoveDown={Boolean(next)}
									onOpen={() =>
										setLightboxTarget({ kind: "photo", id: entry.item.id })
									}
									onEdit={() => setEditor({ mode: "edit", item: entry.item })}
									onDelete={() => void handleDeletePhoto(entry.item)}
									onToggleVisible={() =>
										void handleToggleVisiblePhoto(entry.item)
									}
									onMoveUp={() => void handleMoveEntry(entry, prev)}
									onMoveDown={() => void handleMoveEntry(entry, next)}
								/>
							);
						}
						return (
							<PhotoWallSetCard
								key={entryKey(entry)}
								set={entry.set}
								items={entry.items}
								index={index}
								manageMode={manageMode}
								canEdit={canEdit}
								disabled={busyKey === entryKey(entry)}
								canMoveUp={Boolean(prev)}
								canMoveDown={Boolean(next)}
								onOpen={() =>
									setLightboxTarget({
										kind: "set",
										setId: entry.set.id,
										index: 0,
									})
								}
								onEdit={() =>
									setEditor({
										mode: "edit-set",
										set: entry.set,
										items: entry.items,
									})
								}
								onDelete={() => void handleDeleteSet(entry.set)}
								onToggleVisible={() => void handleToggleVisibleSet(entry.set)}
								onMoveUp={() => void handleMoveEntry(entry, prev)}
								onMoveDown={() => void handleMoveEntry(entry, next)}
							/>
						);
					})}
				</div>
			)}

			{photoLightbox}
			{setLightbox}

			{editor && (
				<PhotoWallEditor
					key={
						editor.mode === "edit"
							? `photo:${editor.item.id}`
							: editor.mode === "edit-set"
								? `set:${editor.set.id}`
								: "create"
					}
					mode={editor.mode}
					item={editor.mode === "edit" ? editor.item : null}
					photoSet={editor.mode === "edit-set" ? editor.set : null}
					setItems={editor.mode === "edit-set" ? editor.items : []}
					onClose={() => setEditor(null)}
					onSaved={handleSaved}
				/>
			)}
		</section>
	);
}
