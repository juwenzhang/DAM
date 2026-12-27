import {
	CalendarDays,
	ChevronLeft,
	ChevronRight,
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
import {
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
}

export function PhotoWallLightbox({
	items,
	index,
	onClose,
	onIndexChange,
	canEdit = false,
	onEdit,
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

	const title =
		photoLocalizedText(locale, item.title, item.titleEn) || m.photos_untitled();
	const caption = photoLocalizedText(locale, item.caption, item.captionEn);
	const alt = photoLocalizedText(locale, item.alt, item.altEn) || title;
	const location = photoLocalizedText(locale, item.location, item.locationEn);

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="w-[min(94vw,980px)] max-w-none overflow-hidden rounded-[24px] p-0">
				<div className="grid md:grid-cols-[minmax(0,1.45fr)_minmax(260px,0.9fr)]">
					<div
						className="relative flex min-h-[280px] items-center justify-center bg-(--void-deep)/70 p-4 md:min-h-[560px]"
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
							className="max-h-[62vh] w-auto max-w-full rounded-[14px] object-contain shadow-2xl md:max-h-[76vh]"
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

					<div className="relative flex max-h-[70vh] flex-col overflow-y-auto p-6 pt-9 md:max-h-[76vh]">
						<div aria-hidden="true" className="photo-modal-tape" />
						<div className="flex flex-wrap items-center gap-2">
							{item.pinned && (
								<span className="inline-flex items-center gap-1 rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-0.5 font-mono text-[10px] text-(--sakura)">
									<Pin size={10} aria-hidden="true" />
									{m.photos_pinned_badge()}
								</span>
							)}
							{item.takenAt && (
								<span className="inline-flex items-center gap-1 font-mono text-[11px] text-(--sakura)">
									<CalendarDays size={12} aria-hidden="true" />
									{item.takenAt}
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
						{item.tags.length > 0 && (
							<div className="mt-4 flex flex-wrap gap-1.5">
								{item.tags.map((tag) => (
									<span
										key={tag}
										className="rounded-full border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1 font-mono text-[10px] text-(--ink-soft)"
									>
										#{tag}
									</span>
								))}
							</div>
						)}
						{canEdit && onEdit && (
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
