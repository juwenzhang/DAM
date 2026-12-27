import {
	ArrowDown,
	ArrowUp,
	Eye,
	EyeOff,
	Images,
	Pencil,
	Pin,
	Trash2,
} from "lucide-react";
import type { CSSProperties } from "react";
import { Button } from "#/components/ui/button";
import { useLocale, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import {
	PHOTO_ACCENT_COLORS,
	type PhotoSetView,
	type PhotoWallItemView,
	photoLocalizedText,
	photoOffsetPx,
	photoTiltDegrees,
	photoYear,
} from "#/modules/photos/domain/photo";

export interface PhotoWallSetCardProps {
	set: PhotoSetView;
	items: PhotoWallItemView[];
	index: number;
	onOpen: () => void;
	manageMode?: boolean;
	canEdit?: boolean;
	canMoveUp?: boolean;
	canMoveDown?: boolean;
	disabled?: boolean;
	onEdit?: () => void;
	onDelete?: () => void;
	onToggleVisible?: () => void;
	onMoveUp?: () => void;
	onMoveDown?: () => void;
}

export function PhotoWallSetCard({
	set,
	items,
	index,
	onOpen,
	manageMode = false,
	canEdit = false,
	canMoveUp = false,
	canMoveDown = false,
	disabled = false,
	onEdit,
	onDelete,
	onToggleVisible,
	onMoveUp,
	onMoveDown,
}: PhotoWallSetCardProps) {
	const m = useM();
	const locale = useLocale();
	const title =
		photoLocalizedText(locale, set.title, set.titleEn) || m.photos_untitled();
	const year = photoYear(set.takenAt);
	const accent = PHOTO_ACCENT_COLORS[set.accent] ?? PHOTO_ACCENT_COLORS.sakura;
	const showAdminControls = manageMode && canEdit;
	const limit = items.length > 4 ? 9 : 4;
	const previewItems = items.slice(0, limit);
	const extraCount = items.length - previewItems.length;
	const columns = previewItems.length > 4 ? "grid-cols-3" : "grid-cols-2";
	const rows = previewItems.length > 4 ? "grid-rows-3" : "grid-rows-2";
	const style = {
		"--photo-tilt": `${photoTiltDegrees(set.id)}deg`,
		"--photo-shift": `${photoOffsetPx(set.id)}px`,
		"--photo-delay": `${-((index % 7) * 850)}ms`,
		"--photo-accent": accent,
	} as CSSProperties;

	return (
		<article
			className={cn(
				"photo-card group relative col-span-2 row-span-4",
				manageMode && !set.visible && "opacity-60",
			)}
			style={style}
		>
			<div className="photo-card-shell">
				<span aria-hidden="true" className="photo-tape" />
				<button
					type="button"
					onClick={onOpen}
					className="relative min-h-0 flex-1 overflow-hidden rounded-[12px] bg-(--void-soft) outline-none focus-visible:ring-2 focus-visible:ring-(--sakura)"
					aria-label={m.photos_open_label({ title })}
				>
					<div
						className={cn(
							"absolute inset-0 grid gap-[2px] p-[2px]",
							columns,
							rows,
						)}
					>
						{previewItems.map((item, photoIndex) => (
							<div
								key={item.id}
								className="relative min-h-0 overflow-hidden rounded-[6px] bg-(--void-soft)"
							>
								<img
									src={item.thumbUrl}
									alt={title}
									loading={index < 4 ? "eager" : "lazy"}
									decoding="async"
									draggable={false}
									className="absolute inset-0 h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
								/>
								{photoIndex === 0 && set.pinned && (
									<span
										className="photo-pin-badge"
										title={m.photos_pinned_badge()}
									>
										<Pin size={10} aria-hidden="true" />
										{m.photos_pinned_badge()}
									</span>
								)}
							</div>
						))}
					</div>
					<span
						aria-hidden="true"
						className="pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 font-mono text-[10px] text-white backdrop-blur-md"
					>
						<Images size={11} aria-hidden="true" />
						{m.photos_set_count({ count: items.length })}
					</span>
					{extraCount > 0 && (
						<span className="pointer-events-none absolute right-2 top-2 rounded-full border border-white/15 bg-black/55 px-2 py-0.5 font-mono text-[10px] text-white backdrop-blur-md">
							+{extraCount}
						</span>
					)}
					{manageMode && !set.visible && (
						<span className="photo-hidden-badge">
							{m.photos_hidden_badge()}
						</span>
					)}
				</button>

				{showAdminControls ? (
					<div className="mt-2 flex items-center justify-between gap-1 px-1">
						<span className="truncate font-[Kalam] text-xs text-(--ink-soft)">
							{title}
						</span>
						<div className="flex shrink-0 items-center gap-0.5">
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								disabled={disabled || !canMoveUp}
								aria-label={m.photos_move_up()}
								className="text-(--ink-soft) hover:text-(--sakura)"
								onClick={onMoveUp}
							>
								<ArrowUp aria-hidden="true" />
							</Button>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								disabled={disabled || !canMoveDown}
								aria-label={m.photos_move_down()}
								className="text-(--ink-soft) hover:text-(--sakura)"
								onClick={onMoveDown}
							>
								<ArrowDown aria-hidden="true" />
							</Button>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								disabled={disabled}
								aria-label={m.photos_edit_set()}
								className="text-(--ink-soft) hover:text-(--sakura)"
								onClick={onEdit}
							>
								<Pencil aria-hidden="true" />
							</Button>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								disabled={disabled}
								aria-label={m.photos_toggle_visible()}
								className="text-(--ink-soft) hover:text-(--sakura)"
								onClick={onToggleVisible}
							>
								{set.visible ? (
									<Eye aria-hidden="true" />
								) : (
									<EyeOff aria-hidden="true" />
								)}
							</Button>
							<Button
								type="button"
								variant="ghost"
								size="icon-xs"
								disabled={disabled}
								aria-label={m.photos_delete_set()}
								className="text-(--ink-soft) hover:text-(--sakura-deep)"
								onClick={onDelete}
							>
								<Trash2 aria-hidden="true" />
							</Button>
						</div>
					</div>
				) : (
					<div className="mt-2 flex items-center justify-between gap-2 px-1">
						<span className="truncate font-[Kalam] text-xs text-(--ink-soft)">
							{title}
						</span>
						{year && (
							<span className="shrink-0 font-mono text-[10px] text-(--sakura)">
								{year}
							</span>
						)}
					</div>
				)}
			</div>
		</article>
	);
}
