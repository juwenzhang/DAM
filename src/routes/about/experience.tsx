import { createFileRoute, Link } from "@tanstack/react-router";
import { Pencil } from "lucide-react";
import {
	useCallback,
	useEffect,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { StatStrip } from "#/components/layout/StatStrip";
import { Button } from "#/components/ui/button";
import { useM } from "#/lib/locale";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { useViewer } from "#/modules/auth/web/use-viewer";
import type { ExperienceEntry } from "#/modules/experience/domain/experience";
import { buildExperienceEntries } from "#/modules/experience/seed/experience.seed";
import {
	ExperienceFilter,
	type ExperienceFilterKey,
	ExperienceTimeline,
} from "#/modules/experience/web/components";
import type { ProjectSeed } from "#/modules/projects/domain/project";
import { useSiteContent } from "#/modules/site/web/profile-context";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";

/** 分组切换动画的稳定时间（最大交错延迟 + 行高过渡），期间不重复触发切换 */
const GROUP_SETTLE_MS = 760;
const RECHECK_DELAY_MS = GROUP_SETTLE_MS + 220;

interface ExperienceLayout {
	entries: ReturnType<typeof buildExperienceEntries>;
	hiddenEntries: ReturnType<typeof buildExperienceEntries>;
	anchorIds: string[];
	groups: { anchorId: string; entryIds: string[] }[];
}

function buildExperienceLayout(
	projects: ProjectSeed[],
	experiences: ExperienceEntry[],
): ExperienceLayout {
	const entries = buildExperienceEntries(projects, experiences);
	const flags = entries.map((entry, index) => {
		return (
			index === 0 ||
			entry.category === "work" ||
			entry.category === "campus" ||
			entry.category === "github"
		);
	});
	const hiddenEntries = entries.filter((_, index) => !flags[index]);
	const anchorIds = entries
		.filter((_, index) => flags[index])
		.map((entry) => entry.id);
	const groups: { anchorId: string; entryIds: string[] }[] = [];
	let currentAnchorId = entries[0]?.id;
	let currentEntryIds: string[] = [];
	for (let index = 0; index < entries.length; index += 1) {
		const entry = entries[index];
		if (flags[index]) {
			if (currentAnchorId && currentEntryIds.length > 0) {
				groups.push({ anchorId: currentAnchorId, entryIds: currentEntryIds });
			}
			currentAnchorId = entry.id;
			currentEntryIds = [];
		} else {
			currentEntryIds.push(entry.id);
		}
	}
	if (currentAnchorId && currentEntryIds.length > 0) {
		groups.push({ anchorId: currentAnchorId, entryIds: currentEntryIds });
	}
	return { entries, hiddenEntries, anchorIds, groups };
}

/**
 * 根据滚动方向与锚点在视口中的位置，决定当前应该展开哪一组经历。
 * 向下：找最后一个进入视口上部的锚点；向上：找最靠前进入视口下部的锚点。
 */
function resolveGroupForScroll(
	direction: 1 | -1,
	layout: Pick<ExperienceLayout, "anchorIds" | "groups">,
) {
	if (direction === -1 && window.scrollY <= 2) {
		return { target: null, anchorId: undefined };
	}
	const viewportHeight = window.innerHeight;
	const threshold =
		direction === 1
			? Math.min(viewportHeight * 0.35, 340)
			: Math.min(viewportHeight * 0.55, 520);
	const measured = layout.anchorIds
		.map((id, index) => ({
			id,
			index,
			rect: document
				.querySelector<HTMLElement>(`[data-experience-id="${id}"]`)
				?.getBoundingClientRect(),
		}))
		.filter((item) => item.rect);
	if (measured.length === 0) return null;

	if (direction === 1) {
		const passed = measured.filter(
			(item) => item.rect && item.rect.top < threshold,
		);
		if (passed.length === 0) return null;
		const last = passed.reduce((best, item) =>
			item.index > best.index ? item : best,
		);
		const target = last.index < layout.groups.length ? last.index : null;
		return {
			target,
			anchorId: last.index > 0 ? layout.anchorIds[last.index] : undefined,
		};
	}

	const passed = measured.filter(
		(item) => item.rect && item.rect.top > threshold,
	);
	if (passed.length === 0) return null;
	const first = passed.reduce((best, item) =>
		item.index < best.index ? item : best,
	);
	const candidate = first.index - 1;
	const target =
		candidate >= 0 && candidate < layout.groups.length ? candidate : null;
	return { target, anchorId: undefined };
}

export const Route = createFileRoute("/about/experience")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.experience_meta_title(),
			description: m.experience_meta_description(),
			path: "/about/experience",
			jsonLd: [
				jsonLdCollectionPage(
					{
						name: m.experience_collection_name(),
						description: m.experience_meta_description(),
						path: "/about/experience",
					},
					profile,
				),
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_about(), path: "/about" },
					{
						name: m.experience_collection_name(),
						path: "/about/experience",
					},
				]),
			],
		});
	},
	component: ExperiencePage,
});

function ExperiencePage() {
	const m = useM();
	const { data: viewer } = useViewer();
	const canEdit = Boolean(viewer?.signedIn && viewer.isPrimaryOwner);
	const { projects, experiences } = useSiteContent();
	const layout = useMemo(
		() => buildExperienceLayout(projects, experiences),
		[projects, experiences],
	);
	const [filter, setFilter] = useState<ExperienceFilterKey>("all");
	const [activeGroupId, setActiveGroupId] = useState<number | null>(null);
	const activeGroupRef = useRef<number | null>(null);
	const previousGroupRef = useRef<number | null>(null);
	const lastScrollDirectionRef = useRef<1 | -1>(1);

	// 切换分组前记录锚点，动画期间逐帧补偿滚动位置，避免当前卡片跳动
	const anchorRef = useRef<{ id: string; top: number } | null>(null);
	const anchorRafRef = useRef<number | null>(null);
	const groupChangedAtRef = useRef(0);

	const filteredEntries =
		filter === "all"
			? layout.entries
			: layout.entries.filter((entry) => entry.category === filter);

	const hiddenIds =
		filter === "all"
			? new Set(layout.hiddenEntries.map((entry) => entry.id))
			: undefined;
	const expandedIds =
		filter === "all" && activeGroupId !== null
			? new Set(layout.groups[activeGroupId]?.entryIds ?? [])
			: undefined;

	const swapGroupWithAnchor = useCallback(
		(target: number | null, anchorId?: string) => {
			if (activeGroupRef.current === target) return;
			if (anchorRef.current) return;
			if (anchorId) {
				const anchor = document.querySelector<HTMLElement>(
					`[data-experience-id="${anchorId}"]`,
				);
				if (anchor) {
					anchorRef.current = {
						id: anchorId,
						top: anchor.getBoundingClientRect().top,
					};
				}
			}
			activeGroupRef.current = target;
			setActiveGroupId(target);
		},
		[],
	);

	const applyScrollDirection = useCallback(
		(direction: 1 | -1) => {
			lastScrollDirectionRef.current = direction;
			const candidate = resolveGroupForScroll(direction, layout);
			if (!candidate) return;
			swapGroupWithAnchor(
				candidate.target,
				direction === 1 ? candidate.anchorId : undefined,
			);
		},
		[swapGroupWithAnchor, layout],
	);

	// 监听滚动：向下逐段展开下一组，向上逐段折叠并恢复上一组
	useEffect(() => {
		if (filter !== "all") return;

		let lastScrollY = window.scrollY;
		let raf = 0;

		const handleScroll = () => {
			cancelAnimationFrame(raf);
			raf = requestAnimationFrame(() => {
				const currentY = window.scrollY;
				if (currentY === lastScrollY) return;
				const direction: 1 | -1 = currentY > lastScrollY ? 1 : -1;
				lastScrollY = currentY;
				lastScrollDirectionRef.current = direction;
				if (performance.now() - groupChangedAtRef.current < GROUP_SETTLE_MS) {
					return;
				}
				const candidate = resolveGroupForScroll(direction, layout);
				if (!candidate) return;
				swapGroupWithAnchor(
					candidate.target,
					direction === 1 ? candidate.anchorId : undefined,
				);
			});
		};

		window.addEventListener("scroll", handleScroll, { passive: true });
		return () => {
			cancelAnimationFrame(raf);
			window.removeEventListener("scroll", handleScroll);
		};
	}, [filter, swapGroupWithAnchor, layout]);

	// 分组变化后：启动稳定锁，并在动画结束后按当前滚动方向校正一次
	useEffect(() => {
		if (previousGroupRef.current === activeGroupId) return;
		previousGroupRef.current = activeGroupId;
		activeGroupRef.current = activeGroupId;
		if (filter !== "all") return;

		groupChangedAtRef.current = performance.now();
		const timer = window.setTimeout(() => {
			applyScrollDirection(lastScrollDirectionRef.current);
		}, RECHECK_DELAY_MS);
		return () => window.clearTimeout(timer);
	}, [activeGroupId, applyScrollDirection, filter]);

	// 收起上方分组（或同时展开下方分组）时，把触发切换的锚点固定在原来的屏幕位置
	useLayoutEffect(() => {
		// activeGroupId 变化后触发新的锚点补偿循环
		void activeGroupId;
		const pending = anchorRef.current;
		if (!pending) return;

		let cancelled = false;
		let lastSetY = window.scrollY;
		let userDelta = 0;

		const deadline = performance.now() + GROUP_SETTLE_MS;
		const tick = () => {
			if (cancelled) return;
			const anchor = document.querySelector<HTMLElement>(
				`[data-experience-id="${pending.id}"]`,
			);
			if (anchor) {
				const currentY = window.scrollY;
				const nativeDelta = currentY - lastSetY;
				if (nativeDelta !== 0) userDelta += nativeDelta;
				const targetTop = pending.top - userDelta;
				const delta = anchor.getBoundingClientRect().top - targetTop;
				if (Math.abs(delta) > 0.5) window.scrollBy(0, delta);
				lastSetY = window.scrollY;
			}
			if (performance.now() < deadline) {
				anchorRafRef.current = requestAnimationFrame(tick);
			} else {
				anchorRafRef.current = null;
				anchorRef.current = null;
			}
		};
		anchorRafRef.current = requestAnimationFrame(tick);

		return () => {
			cancelled = true;
			if (anchorRafRef.current !== null) {
				cancelAnimationFrame(anchorRafRef.current);
				anchorRafRef.current = null;
			}
			// 只有仍然是本次锚点时才清空，避免新一轮切换的待处理锚点被上一轮清理掉
			if (anchorRef.current === pending) anchorRef.current = null;
		};
	}, [activeGroupId]);

	const resetGroupTracking = () => {
		activeGroupRef.current = null;
		previousGroupRef.current = null;
		groupChangedAtRef.current = 0;
		if (anchorRafRef.current !== null) {
			cancelAnimationFrame(anchorRafRef.current);
			anchorRafRef.current = null;
		}
		anchorRef.current = null;
		setActiveGroupId(null);
	};

	const workCount = layout.entries.filter(
		(entry) => entry.category === "work",
	).length;
	const campusCount = layout.entries.filter(
		(entry) => entry.category === "campus",
	).length;
	const projectCount = layout.entries.filter(
		(entry) => entry.category === "project",
	).length;
	const githubCount = layout.entries.filter(
		(entry) => entry.category === "github",
	).length;

	const stats = [
		{
			label: m.experience_stat_total(),
			value: `${layout.entries.length}`,
			icon: "folder-event",
		},
		{
			label: m.experience_stat_work(),
			value: `${workCount}`,
			icon: "folder-client",
		},
		{
			label: m.experience_stat_campus(),
			value: `${campusCount}`,
			icon: "folder-class",
		},
		{
			label: m.experience_stat_projects(),
			value: `${projectCount}`,
			icon: "folder-project",
		},
		{
			label: m.experience_stat_github(),
			value: `${githubCount}`,
			icon: "folder-github",
		},
	];

	return (
		<div>
			{canEdit && (
				<div className="mt-6 flex justify-end">
					<Button asChild variant="outline" size="sm">
						<Link
							to="/settings/manage"
							search={{ tab: "experience" }}
							preload="intent"
						>
							<Pencil size={13} aria-hidden="true" />
							{m.experience_manage_button()}
						</Link>
					</Button>
				</div>
			)}
			<StatStrip items={stats} delay={140} />
			<div className="rise-in mt-8" style={{ animationDelay: "180ms" }}>
				<ExperienceFilter
					active={filter}
					onChange={(next) => {
						setFilter(next);
						resetGroupTracking();
					}}
				/>
			</div>
			<main className="rise-in mt-8" style={{ animationDelay: "220ms" }}>
				<ExperienceTimeline
					entries={filteredEntries}
					hiddenIds={hiddenIds}
					expandedIds={expandedIds}
				/>
			</main>
		</div>
	);
}
