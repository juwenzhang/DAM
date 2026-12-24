import { ChevronDown, List } from "lucide-react";
import {
	type MouseEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import type { TocItem } from "#/modules/blog/domain/post";

function useActiveHeading(items: TocItem[]) {
	const [activeId, setActiveId] = useState("");
	const idsKey = items.map((item) => item.id).join("|");

	useEffect(() => {
		const ids = idsKey ? idsKey.split("|") : [];
		const elements = ids
			.map((id) => document.getElementById(id))
			.filter((element): element is HTMLElement => element !== null);

		if (elements.length === 0) return;

		let frame = 0;
		const update = () => {
			frame = 0;
			const offset = 128;
			let current = elements[0]?.id ?? "";

			for (const element of elements) {
				if (element.getBoundingClientRect().top <= offset) {
					current = element.id;
				} else {
					break;
				}
			}

			const atBottom =
				window.innerHeight + window.scrollY >=
				document.documentElement.scrollHeight - 4;
			if (atBottom) {
				current = elements[elements.length - 1]?.id ?? current;
			}

			setActiveId((previous) => (previous === current ? previous : current));
		};

		const scheduleUpdate = () => {
			if (!frame) frame = requestAnimationFrame(update);
		};

		update();
		window.addEventListener("scroll", scheduleUpdate, { passive: true });
		window.addEventListener("resize", scheduleUpdate);

		return () => {
			if (frame) cancelAnimationFrame(frame);
			window.removeEventListener("scroll", scheduleUpdate);
			window.removeEventListener("resize", scheduleUpdate);
		};
	}, [idsKey]);

	return [activeId, setActiveId] as const;
}

export function ArticleToc({
	items,
	variant,
}: {
	items: TocItem[];
	variant: "mobile" | "desktop";
}) {
	const m = useM();
	const [activeId, setActiveId] = useActiveHeading(items);
	const detailsRef = useRef<HTMLDetailsElement | null>(null);
	const scrollContainerRef = useRef<HTMLElement | null>(null);
	const itemRefs = useRef<Map<string, HTMLAnchorElement>>(new Map());

	// 让 TOC 内部滚动条跟随文章滚动：高亮项离开可视区域时把它居中滚入视野
	const scrollActiveIntoView = useCallback(() => {
		if (!activeId) return;
		const container = scrollContainerRef.current;
		const activeElement = itemRefs.current.get(activeId);
		if (!container || !activeElement) return;
		if (
			container.clientHeight === 0 ||
			container.scrollHeight <= container.clientHeight + 1
		) {
			return;
		}
		const containerRect = container.getBoundingClientRect();
		const itemRect = activeElement.getBoundingClientRect();
		const padding = 24;
		if (
			itemRect.top >= containerRect.top + padding &&
			itemRect.bottom <= containerRect.bottom - padding
		) {
			return;
		}
		const reduceMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		const offset =
			itemRect.top -
			containerRect.top +
			itemRect.height / 2 -
			container.clientHeight / 2;
		container.scrollTo({
			top: Math.max(0, container.scrollTop + offset),
			behavior: reduceMotion ? "auto" : "smooth",
		});
	}, [activeId]);

	useEffect(() => {
		scrollActiveIntoView();
	}, [scrollActiveIntoView]);

	if (items.length === 0) return null;

	const handleClick = (event: MouseEvent<HTMLAnchorElement>, id: string) => {
		const target = document.getElementById(id);
		if (!target) return;

		event.preventDefault();
		setActiveId(id);
		if (variant === "mobile" && detailsRef.current) {
			detailsRef.current.open = false;
		}

		const reduceMotion = window.matchMedia(
			"(prefers-reduced-motion: reduce)",
		).matches;
		target.scrollIntoView({
			behavior: reduceMotion ? "auto" : "smooth",
			block: "start",
		});
	};

	const list = (
		<ul className="space-y-0.5">
			{items.map((item) => {
				const active = activeId === item.id;
				return (
					<li
						key={`${variant}-${item.id}`}
						className={cn(
							item.level === 2 && "pl-2",
							item.level === 3 && "pl-5",
						)}
					>
						<a
							ref={(node) => {
								if (node) itemRefs.current.set(item.id, node);
								else itemRefs.current.delete(item.id);
							}}
							href={`#${item.id}`}
							onClick={(event) => handleClick(event, item.id)}
							aria-current={active ? "location" : undefined}
							className={cn(
								"block rounded-lg border-l-2 py-1.5 pr-2 leading-5 break-words no-underline transition-colors",
								item.level === 1
									? "pl-2 text-[0.84rem] font-semibold"
									: item.level === 2
										? "pl-2 text-[0.8rem] font-medium"
										: "pl-2 text-[0.76rem]",
								active
									? "border-(--sakura) bg-(--chip-bg) text-(--sakura)"
									: "border-transparent text-(--ink-soft) hover:border-(--sakura-deep) hover:text-(--ink)",
							)}
						>
							{item.text}
						</a>
					</li>
				);
			})}
		</ul>
	);

	if (variant === "mobile") {
		return (
			<details
				ref={detailsRef}
				onToggle={(event) => {
					if (event.currentTarget.open) {
						requestAnimationFrame(() => scrollActiveIntoView());
					}
				}}
				className="group mb-8 rounded-2xl border border-(--line) bg-(--chip-bg) xl:hidden"
			>
				<summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 font-mono text-xs tracking-[0.12em] text-(--sakura) [&::-webkit-details-marker]:hidden">
					<span className="inline-flex items-center gap-2">
						<List size={14} aria-hidden="true" />
						{m.blog_toc_title()}
						<span className="text-(--ink-soft)">/ {items.length}</span>
					</span>
					<ChevronDown
						size={15}
						aria-hidden="true"
						className="transition-transform group-open:rotate-180"
					/>
				</summary>
				<nav
					ref={(node) => {
						scrollContainerRef.current = node;
					}}
					aria-label={m.blog_toc_aria()}
					className="max-h-[min(60vh,26rem)] overflow-y-auto border-t border-(--line) px-4 py-3"
				>
					{list}
				</nav>
			</details>
		);
	}

	return (
		<aside className="hidden xl:block">
			<div className="sticky top-24">
				<nav
					aria-label={m.blog_toc_aria()}
					className="island-shell hud-corners rounded-2xl p-5"
				>
					<p className="island-kicker">{m.blog_toc_kicker()}</p>
					<p className="display-title mt-1 text-base font-bold text-(--ink)">
						{m.blog_toc_title()}
					</p>
					<div
						ref={(node) => {
							scrollContainerRef.current = node;
						}}
						className="mt-4 max-h-[calc(100vh-11rem)] overflow-y-auto pr-1"
					>
						{list}
					</div>
				</nav>
			</div>
		</aside>
	);
}
