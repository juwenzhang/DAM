import {
	ArrowDown,
	ArrowUp,
	Eye,
	EyeOff,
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
	type PhotoWallItemView,
	photoLocalizedText,
	photoOffsetPx,
	photoTiltDegrees,
	photoYear,
} from "#/modules/photos/domain/photo";

const SPAN_CLASSES: Record<PhotoWallItemView["span"], string> = {
	square: "col-span-1 row-span-4",
	wide: "col-span-2 row-span-3",
	tall: "col-span-1 row-span-6",
};

export interface PhotoWallCardProps {
	item: PhotoWallItemView;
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

export function PhotoWallCard({
	item,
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
}: PhotoWallCardProps) {
	const m = useM();
	const locale = useLocale();
	const title =
		photoLocalizedText(locale, item.title, item.titleEn) || m.photos_untitled();
	const alt = photoLocalizedText(locale, item.alt, item.altEn) || title;
	const year = photoYear(item.takenAt);
	const accent = PHOTO_ACCENT_COLORS[item.accent] ?? PHOTO_ACCENT_COLORS.sakura;
	const showAdminControls = manageMode && canEdit;
	const style = {
		"--photo-tilt": `${photoTiltDegrees(item.id)}deg`,
		"--photo-shift": `${photoOffsetPx(item.id)}px`,
		"--photo-delay": `${-((index % 7) * 850)}ms`,
		"--photo-accent": accent,
	} as CSSProperties;

	return (
		<article
			className={cn(
				"photo-card group relative",
				SPAN_CLASSES[item.span],
				manageMode && !item.visible && "opacity-60",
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
					<img
						src={item.thumbUrl}
						alt={alt}
						width={item.width || undefined}
						height={item.height || undefined}
						loading={index < 4 ? "eager" : "lazy"}
						decoding="async"
						draggable={false}
						className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.04]"
					/>
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,transparent_55%,rgba(20,10,14,0.36)_100%)] opacity-0 transition-opacity duration-300 group-hover:opacity-100"
					/>
					{item.pinned && (
						<span className="photo-pin-badge" title={m.photos_pinned_badge()}>
							<Pin size={11} aria-hidden="true" />
							{m.photos_pinned_badge()}
						</span>
					)}
					{manageMode && !item.visible && (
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
								aria-label={m.photos_edit()}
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
								{item.visible ? (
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
								aria-label={m.photos_delete()}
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
