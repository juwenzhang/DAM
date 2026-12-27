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
	type PhotoWallItemView,
	photoYear,
} from "#/modules/photos/domain/photo";
import { deletePhotoFn, reorderPhotosFn, updatePhotoFn } from "./functions";
import { PhotoWallCard } from "./photo-wall-card";
import { PhotoWallEditor } from "./photo-wall-editor";
import { PhotoWallLightbox } from "./photo-wall-lightbox";

export interface PhotoWallProps {
	items: PhotoWallItemView[];
	adminItems: PhotoWallItemView[];
	canEdit: boolean;
}

type EditorState =
	| { mode: "create" }
	| { mode: "edit"; item: PhotoWallItemView }
	| null;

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

const chipClass = (active: boolean) =>
	cn(
		"rounded-full border px-3 py-1 font-mono text-[11px] transition-colors",
		active
			? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
			: "border-transparent text-(--ink-soft) hover:text-(--ink)",
	);

export function PhotoWall({ items, adminItems, canEdit }: PhotoWallProps) {
	const m = useM();
	const router = useRouter();
	const [activeTag, setActiveTag] = useState("all");
	const [activeYear, setActiveYear] = useState("all");
	const [manageMode, setManageMode] = useState(false);
	const [lightboxId, setLightboxId] = useState<string | null>(null);
	const [editor, setEditor] = useState<EditorState>(null);
	const [busyId, setBusyId] = useState<string | null>(null);
	const [actionError, setActionError] = useState<string | null>(null);

	const source = manageMode && canEdit ? adminItems : items;
	const availableTags = useMemo(
		() => Array.from(new Set(source.flatMap((item) => item.tags))),
		[source],
	);
	const availableYears = useMemo(
		() =>
			Array.from(
				new Set(source.map((item) => photoYear(item.takenAt)).filter(Boolean)),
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
		return source.filter((item) => {
			if (effectiveTag !== "all") {
				const tag = effectiveTag.toLowerCase();
				if (!item.tags.some((value) => value.toLowerCase() === tag)) {
					return false;
				}
			}
			if (
				effectiveYear !== "all" &&
				photoYear(item.takenAt) !== effectiveYear
			) {
				return false;
			}
			return true;
		});
	}, [source, effectiveTag, effectiveYear]);

	const lightboxIndex = lightboxId
		? filtered.findIndex((item) => item.id === lightboxId)
		: -1;
	const lightboxActiveIndex = lightboxIndex >= 0 ? lightboxIndex : null;

	useEffect(() => {
		if (lightboxId && lightboxIndex < 0) setLightboxId(null);
	}, [lightboxId, lightboxIndex]);

	const handleSaved = async () => {
		setEditor(null);
		setActionError(null);
		await router.invalidate();
	};

	const handleDelete = async (item: PhotoWallItemView) => {
		if (
			typeof window !== "undefined" &&
			!window.confirm(m.photos_delete_confirm())
		) {
			return;
		}
		setBusyId(item.id);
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
			setBusyId(null);
		}
	};

	const handleToggleVisible = async (item: PhotoWallItemView) => {
		setBusyId(item.id);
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
			setBusyId(null);
		}
	};

	const handleMove = async (id: string, peerId: string | undefined) => {
		if (!peerId) return;
		const ids = adminItems.map((item) => item.id);
		const from = ids.indexOf(id);
		const to = ids.indexOf(peerId);
		if (from < 0 || to < 0) return;
		const swapped = [...ids];
		const fromId = swapped[from];
		swapped[from] = swapped[to] as string;
		swapped[to] = fromId as string;
		setBusyId(id);
		setActionError(null);
		try {
			const result = await reorderPhotosFn({ data: { ids: swapped } });
			if (!result.reordered) setActionError(m.photos_action_failed());
			await router.invalidate();
		} catch (cause) {
			setActionError(
				cause instanceof Error ? cause.message : m.photos_action_failed(),
			);
		} finally {
			setBusyId(null);
		}
	};

	const handleRandom = () => {
		if (filtered.length === 0) return;
		const pick = filtered[Math.floor(Math.random() * filtered.length)];
		if (pick) setLightboxId(pick.id);
	};

	const hasFilters = effectiveTag !== "all" || effectiveYear !== "all";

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
						{m.photos_count({ count: filtered.length })}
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
					{filtered.map((item, index) => {
						const prev = index > 0 ? filtered[index - 1] : undefined;
						const next =
							index < filtered.length - 1 ? filtered[index + 1] : undefined;
						return (
							<PhotoWallCard
								key={item.id}
								item={item}
								index={index}
								manageMode={manageMode}
								canEdit={canEdit}
								disabled={busyId === item.id}
								canMoveUp={Boolean(prev)}
								canMoveDown={Boolean(next)}
								onOpen={() => setLightboxId(item.id)}
								onEdit={() => setEditor({ mode: "edit", item })}
								onDelete={() => void handleDelete(item)}
								onToggleVisible={() => void handleToggleVisible(item)}
								onMoveUp={() => void handleMove(item.id, prev?.id)}
								onMoveDown={() => void handleMove(item.id, next?.id)}
							/>
						);
					})}
				</div>
			)}

			<PhotoWallLightbox
				items={filtered}
				index={lightboxActiveIndex}
				onClose={() => setLightboxId(null)}
				onIndexChange={(nextIndex) => {
					const next = filtered[nextIndex];
					if (next) setLightboxId(next.id);
				}}
				canEdit={canEdit}
				onEdit={(item) => {
					setLightboxId(null);
					setEditor({ mode: "edit", item });
				}}
			/>

			{editor && (
				<PhotoWallEditor
					key={editor.mode === "edit" ? editor.item.id : "create"}
					mode={editor.mode}
					item={editor.mode === "edit" ? editor.item : null}
					onClose={() => setEditor(null)}
					onSaved={handleSaved}
				/>
			)}
		</section>
	);
}
