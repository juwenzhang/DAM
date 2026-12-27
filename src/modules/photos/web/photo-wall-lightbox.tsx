import {
	CalendarDays,
	ChevronLeft,
	ChevronRight,
	Images,
	MapPin,
	Pencil,
	Pin,
} from "lucide-react";
import { useEffect, useRef } from "react";
import { Button } from "#/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { useLocale, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import {
	type PhotoSetView,
	type PhotoWallItemView,
	photoLocalizedText,
} from "#/modules/photos/domain/photo";

export interface PhotoLightboxProps {
	items: PhotoWallItemView[];
	index: number | null;
	onClose: () => void;
	onIndexChange: (index: number) => void;
	canEdit?: boolean;
	onEdit?: (item: PhotoWallItemView) => void;
	photoSet?: PhotoSetView | null;
	onEditSet?: (set: PhotoSetView) => void;
}

export function PhotoWallLightbox({
	items,
	index,
	onClose,
	onIndexChange,
	canEdit = false,
	onEdit,
	photoSet = null,
	onEditSet,
}: PhotoLightboxProps) {
	const m = useM();
	const locale = useLocale();
	const touchStartX = useRef<number | null>(null);
	const activeIndex =
		index !== null && index >= 0 && index < items.length ? index : null;
	const item = activeIndex === null ? null : items[activeIndex];

	const step = (direction: 1 | -1) => {
		if (activeIndex === null || items.length === 0) return;
		const next = (activeIndex + direction + items.length) % items.length;
		onIndexChange(next);
	};

	useEffect(() => {
		if (activeIndex === null) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "ArrowLeft") {
				event.preventDefault();
				const next = (activeIndex - 1 + items.length) % items.length;
				onIndexChange(next);
			}
			if (event.key === "ArrowRight") {
				event.preventDefault();
				const next = (activeIndex + 1) % items.length;
				onIndexChange(next);
			}
		};
		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [activeIndex, items.length, onIndexChange]);

	if (!item || activeIndex === null) return null;

	const meta = photoSet ?? item;
	const title =
		photoLocalizedText(locale, meta.title, meta.titleEn) || m.photos_untitled();
	const caption = photoLocalizedText(locale, meta.caption, meta.captionEn);
	const alt = photoLocalizedText(locale, item.alt, item.altEn) || title;
	const location = photoLocalizedText(locale, meta.location, meta.locationEn);
	const tags = meta.tags;

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="w-[min(94vw,980px)] max-w-none overflow-hidden rounded-[24px] p-0">
				<div className="grid md:grid-cols-[minmax(0,1.45fr)_minmax(260px,0.9fr)]">
					<div className="flex min-h-[280px] flex-col bg-(--void-deep)/70 md:min-h-[560px]">
						<div
							className="relative flex min-h-[280px] flex-1 items-center justify-center p-4 md:min-h-[480px]"
							onTouchStart={(event) => {
								touchStartX.current = event.touches[0]?.clientX ?? null;
							}}
							onTouchEnd={(event) => {
								if (touchStartX.current === null) return;
								const endX = event.changedTouches[0]?.clientX;
								const delta =
									touchStartX.current - (typeof endX === "number" ? endX : 0);
								touchStartX.current = null;
								if (Math.abs(delta) > 48) step(delta > 0 ? 1 : -1);
							}}
						>
							<img
								src={item.largeUrl}
								alt={alt}
								width={item.width || undefined}
								height={item.height || undefined}
								draggable={false}
								className="max-h-[56vh] w-auto max-w-full rounded-[14px] object-contain shadow-2xl md:max-h-[68vh]"
							/>
							{items.length > 1 && (
								<>
									<button
										type="button"
										onClick={() => step(-1)}
										aria-label={m.photos_prev()}
										className="absolute left-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55"
									>
										<ChevronLeft size={18} aria-hidden="true" />
									</button>
									<button
										type="button"
										onClick={() => step(1)}
										aria-label={m.photos_next()}
										className="absolute right-3 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full border border-white/15 bg-black/35 text-white backdrop-blur-md transition-colors hover:bg-black/55"
									>
										<ChevronRight size={18} aria-hidden="true" />
									</button>
									<span className="absolute bottom-4 left-1/2 -translate-x-1/2 rounded-full border border-white/10 bg-black/40 px-3 py-1 font-mono text-[11px] text-white/85 backdrop-blur-md">
										{m.photos_lightbox_count({
											current: activeIndex + 1,
											total: items.length,
										})}
									</span>
								</>
							)}
						</div>
						{photoSet && items.length > 1 && (
							<div className="flex gap-2 overflow-x-auto border-t border-white/10 bg-black/25 p-3">
								{items.map((photo, photoIndex) => (
									<button
										key={photo.id}
										type="button"
										onClick={() => onIndexChange(photoIndex)}
										aria-label={m.photos_lightbox_count({
											current: photoIndex + 1,
											total: items.length,
										})}
										aria-current={
											photoIndex === activeIndex ? "true" : undefined
										}
										className={cn(
											"relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition-all",
											photoIndex === activeIndex
												? "border-white"
												: "border-transparent opacity-65 hover:opacity-100",
										)}
									>
										<img
											src={photo.thumbUrl}
											alt=""
											draggable={false}
											className="h-full w-full object-cover"
										/>
									</button>
								))}
							</div>
						)}
					</div>

					<div className="relative flex max-h-[70vh] flex-col overflow-y-auto p-6 pt-9 md:max-h-[76vh]">
						<div aria-hidden="true" className="photo-modal-tape" />
						<div className="flex flex-wrap items-center gap-2">
							{meta.pinned && (
								<span className="inline-flex items-center gap-1 rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-0.5 font-mono text-[10px] text-(--sakura)">
									<Pin size={10} aria-hidden="true" />
									{m.photos_pinned_badge()}
								</span>
							)}
							{photoSet && (
								<span className="inline-flex items-center gap-1 rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-0.5 font-mono text-[10px] text-(--ink-soft)">
									<Images size={11} aria-hidden="true" />
									{m.photos_set_count({ count: items.length })}
								</span>
							)}
							{meta.takenAt && (
								<span className="inline-flex items-center gap-1 font-mono text-[11px] text-(--sakura)">
									<CalendarDays size={12} aria-hidden="true" />
									{meta.takenAt}
								</span>
							)}
						</div>
						<DialogTitle className="display-title mt-3 text-2xl font-bold text-(--ink)">
							{title}
						</DialogTitle>
						<DialogDescription className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-(--ink-soft)">
							{caption || m.photos_story_empty()}
						</DialogDescription>
						{location && (
							<p className="mt-4 inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura)">
								<MapPin size={13} aria-hidden="true" />
								{location}
							</p>
						)}
						{tags.length > 0 && (
							<div className="mt-4 flex flex-wrap gap-1.5">
								{tags.map((tag) => (
									<span
										key={tag}
										className="rounded-full border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1 font-mono text-[10px] text-(--ink-soft)"
									>
										#{tag}
									</span>
								))}
							</div>
						)}
						{canEdit && photoSet && onEditSet && (
							<div className="mt-6 border-t border-(--line) pt-4">
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => onEditSet(photoSet)}
								>
									<Pencil size={14} aria-hidden="true" />
									{m.photos_edit_set()}
								</Button>
							</div>
						)}
						{canEdit && !photoSet && onEdit && (
							<div className="mt-6 border-t border-(--line) pt-4">
								<Button
									type="button"
									variant="outline"
									size="sm"
									onClick={() => onEdit(item)}
								>
									<Pencil size={14} aria-hidden="true" />
									{m.photos_edit()}
								</Button>
							</div>
						)}
					</div>
				</div>
			</DialogContent>
		</Dialog>
	);
}
