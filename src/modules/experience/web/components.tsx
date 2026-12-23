import { ExternalLink } from "lucide-react";
import { Badge } from "#/components/ui/badge";
import { Card } from "#/components/ui/card";
import { type Messages, useLocale, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import {
	type ExperienceCategory,
	type ExperienceEntry,
	type ExperienceType,
	formatDateRange,
	localizeExperienceEntry,
} from "#/modules/experience/domain/experience";

export type ExperienceFilterKey = ExperienceCategory | "all";

function getTypeLabel(type: ExperienceType, m: Messages): string {
	switch (type) {
		case "full-time":
			return m.experience_type_full_time();
		case "internship":
			return m.experience_type_internship();
		case "part-time":
			return m.experience_type_part_time();
		case "contract":
			return m.experience_type_contract();
	}
}

function getCategoryLabel(category: ExperienceCategory, m: Messages): string {
	switch (category) {
		case "work":
			return m.experience_category_work();
		case "campus":
			return m.experience_category_campus();
		case "project":
			return m.experience_category_project();
		case "github":
			return m.experience_category_github();
	}
}

function getEntryBadgeLabel(entry: ExperienceEntry, m: Messages): string {
	if (entry.category === "work" && entry.type) {
		return getTypeLabel(entry.type, m);
	}
	return getCategoryLabel(entry.category, m);
}

function getFilterOptions(m: Messages) {
	return [
		{ key: "all", label: m.experience_category_all() },
		{ key: "work", label: m.experience_category_work() },
		{ key: "campus", label: m.experience_category_campus() },
		{ key: "project", label: m.experience_category_project() },
		{ key: "github", label: m.experience_category_github() },
	] as const;
}

export function ExperienceFilter({
	active,
	onChange,
}: {
	active: ExperienceFilterKey;
	onChange: (key: ExperienceFilterKey) => void;
}) {
	const m = useM();
	const filterOptions = getFilterOptions(m);

	return (
		<fieldset className="flex flex-wrap gap-2 border-0 p-0">
			<legend className="sr-only">{m.experience_filter_legend()}</legend>
			{filterOptions.map(({ key, label }) => (
				<button
					key={key}
					type="button"
					aria-pressed={active === key}
					onClick={() => onChange(key)}
					className={cn(
						"rounded-full border px-4 py-1.5 font-mono text-xs transition-colors",
						active === key
							? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
							: "border-(--line) text-(--ink-soft) hover:text-(--ink)",
					)}
				>
					{label}
				</button>
			))}
		</fieldset>
	);
}

export function ExperienceCard({ entry }: { entry: ExperienceEntry }) {
	const m = useM();
	const locale = useLocale();
	const localized = localizeExperienceEntry(entry, locale);
	const isWork = localized.category === "work";

	return (
		<Card
			className={cn(
				"feature-card island-shell hud-corners relative overflow-hidden rounded-2xl",
				isWork &&
					"border-2 border-(--sakura)/55 shadow-[0_22px_60px_-26px_var(--sakura-deep),0_0_32px_-14px_var(--sakura)]",
			)}
		>
			{localized.backgroundImage && (
				<>
					<img
						src={localized.backgroundImage}
						alt=""
						aria-hidden="true"
						loading="lazy"
						decoding="async"
						className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-45 saturate-[0.85]"
					/>
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 bg-[linear-gradient(110deg,color-mix(in_oklab,var(--void)_93%,transparent)_0%,color-mix(in_oklab,var(--void)_76%,transparent)_58%,color-mix(in_oklab,var(--void)_88%,transparent)_100%)]"
					/>
				</>
			)}
			{isWork && (
				<>
					<span
						aria-hidden="true"
						className="pointer-events-none absolute inset-x-0 top-0 z-10 h-1 bg-[linear-gradient(90deg,var(--sakura),var(--ember),var(--sakura-deep))]"
					/>
					<span
						aria-hidden="true"
						className="pointer-events-none absolute -top-24 -right-20 h-56 w-56 rounded-full bg-[radial-gradient(circle,var(--sakura-glow),transparent_68%)]"
					/>
				</>
			)}
			<div
				className={cn(
					"relative flex flex-col gap-5 p-6 md:flex-row",
					isWork ? "md:gap-6 md:p-8" : "md:p-7",
				)}
			>
				<div
					className={cn(
						"flex shrink-0 items-center justify-center overflow-hidden border",
						isWork
							? "h-16 w-16 rounded-2xl border-(--sakura)/45 bg-white p-2 shadow-[0_0_24px_var(--sakura-glow)]"
							: "h-12 w-12 rounded-xl border-(--chip-line) bg-(--chip-bg) p-1.5",
					)}
				>
					{localized.companyLogo ? (
						<img
							src={localized.companyLogo}
							alt={`${localized.company} logo`}
							className="h-full w-full object-contain"
						/>
					) : (
						<span
							className={cn(
								"display-title font-bold text-(--sakura)",
								isWork ? "text-xl" : "text-lg",
							)}
							aria-hidden="true"
						>
							{localized.company.slice(0, 1)}
						</span>
					)}
				</div>

				<div className="min-w-0 flex-1">
					<div className="flex flex-wrap items-start justify-between gap-3">
						<div>
							{isWork && (
								<p className="mb-1 font-mono text-[0.64rem] font-medium tracking-[0.22em] text-(--sakura) uppercase">
									{m.experience_group_work_title()}
								</p>
							)}
							<h3
								className={cn(
									"display-title font-bold text-(--ink)",
									isWork ? "text-xl md:text-2xl" : "text-lg",
								)}
							>
								{localized.role}
							</h3>
							<p
								className={cn(
									"mt-1 font-mono text-(--ink-soft)",
									isWork ? "text-[0.78rem]" : "text-xs",
								)}
							>
								{localized.company}
								{localized.department && ` · ${localized.department}`}
								{localized.location && ` · ${localized.location}`}
							</p>
						</div>
						<Badge
							variant="outline"
							className={cn(
								"border-(--chip-line) bg-(--chip-bg) font-mono text-[0.7rem] tracking-[0.12em] text-(--sakura) uppercase",
								isWork &&
									"border-transparent bg-(--sakura) font-semibold text-(--primary-foreground)",
							)}
						>
							{getEntryBadgeLabel(localized, m)}
						</Badge>
					</div>

					<p
						className={cn(
							"mt-3 font-mono text-(--sakura)",
							isWork ? "text-sm font-medium" : "text-xs",
						)}
					>
						{formatDateRange(localized, m.common_present())}
					</p>
					<p
						className={cn(
							"mt-3 leading-7 text-(--ink-soft)",
							isWork ? "text-[0.95rem]" : "text-sm",
						)}
					>
						{localized.summary}
					</p>

					{localized.highlights.length > 0 && (
						<ul className="mt-4 space-y-1.5">
							{localized.highlights.map((highlight) => (
								<li
									key={highlight}
									className={cn(
										"flex gap-2 leading-7 text-(--ink-soft)",
										isWork ? "text-[0.95rem]" : "text-sm",
									)}
								>
									<span className="text-(--sakura-deep)" aria-hidden="true">
										▸
									</span>
									<span>{highlight}</span>
								</li>
							))}
						</ul>
					)}

					<div
						className={cn(
							"mt-5 flex flex-wrap items-center gap-2 border-t border-(--line) pt-4",
							isWork && "border-(--sakura)/30",
						)}
					>
						{localized.techStack.map((tech) => (
							<Badge
								key={tech}
								variant="outline"
								className={cn(
									"border-(--line) font-mono text-[0.7rem] text-(--ink-soft)",
									isWork && "border-(--sakura)/35 bg-(--chip-bg) text-(--ink)",
								)}
							>
								{tech}
							</Badge>
						))}
						{localized.links.map((link) => (
							<a
								key={link.url}
								href={link.url}
								target="_blank"
								rel="noopener noreferrer"
								className={cn(
									"ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)",
									isWork &&
										"rounded-full border border-(--sakura)/45 bg-(--chip-bg) px-3 py-1 font-medium",
								)}
							>
								{link.label}
								<ExternalLink size={12} aria-hidden="true" />
							</a>
						))}
					</div>
				</div>
			</div>
		</Card>
	);
}

/** 右栏紧凑卡片：用于项目时间线，压缩留白但保留日期、简介、技术栈与链接 */
export function ExperienceCompactCard({ entry }: { entry: ExperienceEntry }) {
	const m = useM();
	const locale = useLocale();
	const localized = localizeExperienceEntry(entry, locale);

	const coverLink = localized.links[0]?.url;

	return (
		<Card className="feature-card island-shell hud-corners rounded-xl">
			<div className="p-4 md:p-5">
				{localized.coverImage && (
					<a
						href={coverLink}
						target="_blank"
						rel="noopener noreferrer"
						aria-label={`${localized.role} cover`}
						className="group/cover mb-3 block aspect-[1200/630] overflow-hidden rounded-lg border border-(--line) bg-(--void-deep) no-underline"
					>
						<img
							src={localized.coverImage}
							alt={`${localized.role} cover`}
							width={1200}
							height={630}
							loading="lazy"
							decoding="async"
							className="h-full w-full object-cover transition-transform duration-500 group-hover/cover:scale-[1.04]"
						/>
					</a>
				)}
				<div className="flex flex-wrap items-start justify-between gap-2">
					<div className="min-w-0">
						<h3 className="display-title text-base font-bold text-(--ink)">
							{localized.role}
						</h3>
						<p className="mt-0.5 font-mono text-[0.68rem] break-all text-(--ink-soft)">
							{localized.company}
							{localized.department && ` · ${localized.department}`}
						</p>
					</div>
					<Badge
						variant="outline"
						className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.64rem] tracking-[0.1em] text-(--sakura) uppercase"
					>
						{getEntryBadgeLabel(localized, m)}
					</Badge>
				</div>

				<p className="mt-2 font-mono text-[0.7rem] text-(--sakura)">
					{formatDateRange(localized, m.common_present())}
				</p>

				{localized.summary && (
					<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
						{localized.summary}
					</p>
				)}

				<div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-(--line) pt-3">
					{localized.techStack.map((tech) => (
						<Badge
							key={tech}
							variant="outline"
							className="border-(--line) font-mono text-[0.64rem] text-(--ink-soft)"
						>
							{tech}
						</Badge>
					))}
					{localized.links.map((link) => (
						<a
							key={link.url}
							href={link.url}
							target="_blank"
							rel="noopener noreferrer"
							className="ml-auto inline-flex items-center gap-1 font-mono text-[0.68rem] text-(--sakura) no-underline hover:text-(--blush)"
						>
							{link.label}
							<ExternalLink size={11} aria-hidden="true" />
						</a>
					))}
				</div>
			</div>
		</Card>
	);
}

function ExperienceEmpty() {
	const m = useM();
	return (
		<div className="island-shell hud-corners rounded-2xl p-10 text-center">
			<p className="display-title text-lg font-bold text-(--ink)">
				{m.experience_empty_title()}
			</p>
			<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
				{m.experience_empty_body()}
			</p>
		</div>
	);
}

/** 交替时间线：桌面端左右交错排布，手机端单列；支持按当前阶段分组展开 / 收起动画 */
export function ExperienceTimeline({
	entries,
	hiddenIds,
	expandedIds,
}: {
	entries: ExperienceEntry[];
	hiddenIds?: ReadonlySet<string>;
	expandedIds?: ReadonlySet<string>;
}) {
	if (entries.length === 0) return <ExperienceEmpty />;

	// 记录每条折叠经历在所在分组中的顺序，用于组内分批展开 / 收起
	const hiddenRunInfo = new Map<string, { rank: number; size: number }>();
	let runIds: string[] = [];
	const flushRun = () => {
		runIds.forEach((id, rank) => {
			hiddenRunInfo.set(id, { rank, size: runIds.length });
		});
		runIds = [];
	};
	for (const entry of entries) {
		if (hiddenIds?.has(entry.id)) runIds.push(entry.id);
		else flushRun();
	}
	flushRun();

	return (
		<div className="relative" style={{ overflowAnchor: "none" }}>
			<span
				aria-hidden="true"
				className="absolute top-3 bottom-3 left-2 w-px bg-[linear-gradient(180deg,transparent,var(--sakura-deep)_18%,var(--sakura-deep)_82%,transparent)] lg:left-1/2 lg:-translate-x-1/2"
			/>
			<ul>
				{entries.map((entry, index) => {
					const alignLeft = index % 2 === 0;
					const isCompact = entry.category === "project";
					const isWork = entry.category === "work";
					const isCollapsible = hiddenIds?.has(entry.id) ?? false;
					const isExpanded = expandedIds?.has(entry.id) ?? false;
					const collapsed = isCollapsible && !isExpanded;
					const run = hiddenRunInfo.get(entry.id);
					const rank = run?.rank ?? 0;
					const groupSize = run?.size ?? 1;
					const order = isExpanded ? rank : groupSize - 1 - rank;
					const delay = isCollapsible
						? Math.min(Math.floor(order / 3) * 120 + (order % 3) * 28, 620)
						: 0;
					return (
						<li
							key={entry.id}
							data-experience-id={entry.id}
							className="relative"
						>
							<div
								className="experience-collapse-grid"
								data-collapsed={collapsed ? "true" : "false"}
								style={
									isCollapsible ? { transitionDelay: `${delay}ms` } : undefined
								}
							>
								<div
									className="experience-collapse-inner"
									aria-hidden={collapsed || undefined}
									inert={collapsed || undefined}
								>
									<div className="relative pb-8 pl-10 md:pl-12 lg:grid lg:grid-cols-2 lg:gap-12 lg:pl-0">
										<span
											aria-hidden="true"
											className={cn(
												"absolute left-0 flex items-center justify-center lg:left-1/2 lg:-translate-x-1/2",
												isWork
													? "top-8 h-5 w-5"
													: isCompact
														? "top-5 h-4 w-4"
														: "top-8 h-4 w-4",
											)}
										>
											<span
												className={cn(
													"rounded-full bg-(--sakura)",
													isWork
														? "h-3.5 w-3.5 shadow-[0_0_18px_var(--sakura),0_0_0_4px_var(--sakura-glow)]"
														: "h-2.5 w-2.5 shadow-[0_0_10px_var(--sakura-glow)]",
												)}
											/>
										</span>
										<div
											className={cn(
												"min-w-0 lg:row-start-1",
												alignLeft ? "lg:col-start-1" : "lg:col-start-2",
											)}
										>
											{isCompact ? (
												<ExperienceCompactCard entry={entry} />
											) : (
												<ExperienceCard entry={entry} />
											)}
										</div>
									</div>
								</div>
							</div>
						</li>
					);
				})}
			</ul>
		</div>
	);
}
