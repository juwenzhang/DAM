import type {
	AnnualItem,
	AnnualReportView,
	AnnualSectionView,
} from "@dam/contracts/annual/report";
import { annualCoverImageUrl } from "@dam/contracts/annual/report";
import { Link } from "@tanstack/react-router";
import { CalendarRange, ChevronRight, Sparkles } from "lucide-react";
import { BlogTabs } from "#/components/layout/BlogTabs";
import { PageHeader } from "#/components/layout/PageHeader";
import { MarkdownContent } from "#/components/markdown-content";
import { Badge } from "#/components/ui/badge";
import { useLocale, useM } from "#/lib/locale";

function resolveItemMonth(item: AnnualItem): number | undefined {
	if (typeof item.month === "number") return item.month;
	if (item.date && /^\d{4}-\d{2}/.test(item.date)) {
		const month = Number(item.date.slice(5, 7));
		if (month >= 1 && month <= 12) return month;
	}
	return undefined;
}

function localizedReportTitle(report: AnnualReportView, locale: string) {
	return locale === "en" && report.titleEn ? report.titleEn : report.title;
}

function localizedReportSummary(report: AnnualReportView, locale: string) {
	return locale === "en" && report.summaryEn
		? report.summaryEn
		: report.summary;
}

function localizedSectionTitle(section: AnnualSectionView, locale: string) {
	return locale === "en" && section.titleEn ? section.titleEn : section.title;
}

function itemImageUrl(image: string | undefined): string {
	return image ? annualCoverImageUrl(image) : "";
}

function ItemCard({ item }: { item: AnnualItem }) {
	const imageUrl = itemImageUrl(item.image);
	return (
		<article className="rounded-xl border border-(--line) bg-(--chip-bg) p-4">
			{imageUrl && (
				<img
					src={imageUrl}
					alt={item.title}
					loading="lazy"
					className="mb-3 aspect-video w-full rounded-lg border border-(--chip-line) object-cover"
				/>
			)}
			<div className="flex flex-wrap items-center gap-2">
				<h3 className="text-sm font-semibold text-(--ink)">{item.title}</h3>
				{item.date && (
					<time
						dateTime={item.date}
						className="font-mono text-[0.66rem] text-(--sakura)"
					>
						{item.date}
					</time>
				)}
			</div>
			{item.description && (
				<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
					{item.description}
				</p>
			)}
			{item.tags && item.tags.length > 0 && (
				<div className="mt-2 flex flex-wrap gap-1.5">
					{item.tags.map((tag) => (
						<Badge
							key={tag}
							variant="outline"
							className="border-(--chip-line) bg-transparent font-mono text-[0.58rem] text-(--ink-soft)"
						>
							{tag}
						</Badge>
					))}
				</div>
			)}
			{item.link && (
				<a
					href={item.link}
					target="_blank"
					rel="noopener noreferrer"
					className="mt-3 inline-flex items-center gap-1 font-mono text-[0.68rem] text-(--sakura) no-underline hover:underline"
				>
					{item.link}
				</a>
			)}
		</article>
	);
}

function TimelineItems({
	items,
	monthLabel,
	undatedLabel,
}: {
	items: AnnualItem[];
	monthLabel: (month: number) => string;
	undatedLabel: string;
}) {
	const groups = new Map<number, AnnualItem[]>();
	for (const item of items) {
		const month = resolveItemMonth(item) ?? 0;
		const list = groups.get(month) ?? [];
		list.push(item);
		groups.set(month, list);
	}
	const sortedMonths = Array.from(groups.keys()).sort((a, b) => {
		if (a === 0) return 1;
		if (b === 0) return -1;
		return a - b;
	});
	return (
		<div className="mt-4 space-y-6">
			{sortedMonths.map((month) => (
				<div
					key={month}
					id={month > 0 ? `annual-month-${month}` : undefined}
					className="scroll-mt-28"
				>
					<div className="flex items-center gap-2">
						<span className="font-mono text-xs text-(--sakura)">
							{month > 0 ? monthLabel(month) : undatedLabel}
						</span>
						<span className="h-px flex-1 bg-(--line)" />
					</div>
					<div className="mt-3 grid gap-2">
						{groups.get(month)?.map((item) => (
							<ItemCard
								key={`${month}-${item.title}-${item.date ?? item.description ?? ""}`}
								item={item}
							/>
						))}
					</div>
				</div>
			))}
		</div>
	);
}

function SectionItems({
	section,
	m,
}: {
	section: AnnualSectionView;
	m: ReturnType<typeof useM>;
}) {
	if (section.items.length === 0) return null;
	if (section.kind === "timeline") {
		return (
			<TimelineItems
				items={section.items}
				monthLabel={(month) => m.annual_month({ month: `${month}` })}
				undatedLabel={m.annual_month_undated()}
			/>
		);
	}
	if (section.kind === "metrics") {
		return (
			<div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{section.items.map((item) => (
					<div
						key={`${section.key}-${item.title}-${item.description ?? ""}`}
						className="rounded-xl border border-(--line) bg-(--chip-bg) p-4"
					>
						<p className="display-title text-2xl font-bold text-(--sakura)">
							{item.title}
						</p>
						{item.description && (
							<p className="mt-1 text-xs leading-6 text-(--ink-soft)">
								{item.description}
							</p>
						)}
					</div>
				))}
			</div>
		);
	}
	if (section.kind === "photos") {
		return (
			<div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{section.items.map((item) => {
					const imageUrl = itemImageUrl(item.image);
					return (
						<figure
							key={`${section.key}-${item.title}-${item.image ?? ""}`}
							className="overflow-hidden rounded-xl border border-(--line) bg-(--chip-bg)"
						>
							{imageUrl && (
								<img
									src={imageUrl}
									alt={item.title}
									loading="lazy"
									className="aspect-[4/3] w-full object-cover"
								/>
							)}
							<figcaption className="p-3">
								<p className="text-xs font-medium text-(--ink)">{item.title}</p>
								{item.description && (
									<p className="mt-1 text-[0.68rem] leading-5 text-(--ink-soft)">
										{item.description}
									</p>
								)}
							</figcaption>
						</figure>
					);
				})}
			</div>
		);
	}
	return (
		<div className="mt-4 grid gap-3 sm:grid-cols-2">
			{section.items.map((item) => (
				<ItemCard
					key={`${section.key}-${item.title}-${item.date ?? item.description ?? ""}`}
					item={item}
				/>
			))}
		</div>
	);
}

export function AnnualHub({
	reports,
	selectedYear,
	onSelectYear,
}: {
	reports: AnnualReportView[];
	selectedYear: number | undefined;
	onSelectYear: (year: number) => void;
}) {
	const m = useM();
	const locale = useLocale();
	const years = reports.map((report) => report.year).sort((a, b) => b - a);
	const report =
		reports.find((item) => item.year === selectedYear) ?? reports[0];

	const timelineMonths = new Set<number>();
	if (report) {
		for (const section of report.sections) {
			if (section.kind !== "timeline") continue;
			for (const item of section.items) {
				const month = resolveItemMonth(item);
				if (month) timelineMonths.add(month);
			}
		}
	}

	const handleMonthJump = (month: number) => {
		if (typeof document === "undefined") return;
		document
			.getElementById(`annual-month-${month}`)
			?.scrollIntoView({ behavior: "smooth", block: "start" });
	};

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.annual_kicker()}
				title={m.annual_title()}
				sub={m.annual_sub()}
			/>
			<BlogTabs active="annual" />

			{!report ? (
				<div className="island-shell hud-corners mt-10 rounded-2xl p-8 text-center">
					<CalendarRange
						size={28}
						aria-hidden="true"
						className="mx-auto text-(--sakura)"
					/>
					<h2 className="display-title mt-4 text-xl font-bold text-(--ink)">
						{m.annual_empty_title()}
					</h2>
					<p className="mt-2 text-sm text-(--ink-soft)">
						{m.annual_empty_sub()}
					</p>
					<Link
						to="/blog"
						preload="intent"
						className="mt-5 inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline hover:underline"
					>
						{m.blog_tab_posts()}
						<ChevronRight size={13} aria-hidden="true" />
					</Link>
				</div>
			) : (
				<div className="mt-10 grid gap-8 lg:grid-cols-[210px_minmax(0,1fr)]">
					<aside className="lg:sticky lg:top-24 lg:self-start">
						<div className="rounded-2xl border border-(--line) bg-(--chip-bg) p-4">
							<p className="island-kicker">{m.annual_years_label()}</p>
							<div className="mt-3 flex flex-wrap gap-1.5 lg:flex-col">
								{years.map((year) => {
									const active = year === report.year;
									return (
										<button
											key={year}
											type="button"
											onClick={() => onSelectYear(year)}
											aria-current={active ? "true" : undefined}
											className={`w-full rounded-lg border px-3 py-2 text-left font-mono text-xs transition-colors ${
												active
													? "border-(--chip-line) bg-(--surface) text-(--sakura)"
													: "border-transparent text-(--ink-soft) hover:text-(--ink)"
											}`}
										>
											{year}
										</button>
									);
								})}
							</div>

							<div className="mt-5 border-t border-(--line) pt-4">
								<p className="island-kicker">{m.annual_months_label()}</p>
								<div className="mt-3 grid grid-cols-4 gap-1.5 lg:grid-cols-3">
									{Array.from({ length: 12 }, (_, index) => index + 1).map(
										(month) => {
											const hasEvents = timelineMonths.has(month);
											return (
												<button
													key={month}
													type="button"
													disabled={!hasEvents}
													onClick={() => handleMonthJump(month)}
													className={`rounded-md border px-2 py-1 font-mono text-[0.66rem] transition-colors ${
														hasEvents
															? "border-(--chip-line) bg-(--surface) text-(--ink-soft) hover:border-(--sakura) hover:text-(--sakura)"
															: "border-transparent text-(--ink-soft)/35"
													}`}
												>
													{m.annual_month({ month: `${month}` })}
												</button>
											);
										},
									)}
								</div>
							</div>
						</div>
					</aside>

					<main className="min-w-0">
						<header className="island-shell hud-corners relative overflow-hidden rounded-2xl p-5 md:p-8">
							{report.coverImageUrl && (
								<img
									src={report.coverImageUrl}
									alt={localizedReportTitle(report, locale)}
									className="mb-5 aspect-[16/7] w-full rounded-xl border border-(--chip-line) object-cover"
								/>
							)}
							<div className="flex flex-wrap items-center gap-2">
								<span className="font-mono text-xs tracking-[0.18em] text-(--sakura) uppercase">
									{report.year}
								</span>
								{report.keywords.map((keyword) => (
									<Badge
										key={keyword}
										variant="outline"
										className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)"
									>
										<Sparkles size={10} aria-hidden="true" />
										{keyword}
									</Badge>
								))}
							</div>
							<h1 className="display-title mt-3 text-3xl leading-tight font-bold text-(--ink) md:text-4xl">
								{localizedReportTitle(report, locale)}
							</h1>
							{localizedReportSummary(report, locale) && (
								<p className="mt-4 text-base leading-8 text-(--ink-soft)">
									{localizedReportSummary(report, locale)}
								</p>
							)}
						</header>

						<div className="mt-8 space-y-8">
							{report.sections.map((section) => {
								const html =
									locale === "en" && section.htmlEn
										? section.htmlEn
										: section.html;
								return (
									<section
										key={section.id ?? section.key}
										id={`annual-section-${section.key}`}
										className="island-shell hud-corners scroll-mt-28 rounded-2xl p-5 md:p-7"
									>
										<div className="flex flex-wrap items-center gap-2">
											<p className="island-kicker">{section.kind}</p>
											{section.visibility === "private" && (
												<Badge
													variant="outline"
													className="border-(--chip-line) bg-transparent font-mono text-[0.58rem] text-(--ink-soft)"
												>
													{m.annual_private_badge()}
												</Badge>
											)}
										</div>
										<h2 className="display-title mt-1.5 text-2xl font-bold text-(--ink)">
											{localizedSectionTitle(section, locale)}
										</h2>
										{html && (
											<div className="mt-4">
												<MarkdownContent html={html} />
											</div>
										)}
										<section className="mt-2">
											<SectionItems section={section} m={m} />
										</section>
									</section>
								);
							})}
						</div>
					</main>
				</div>
			)}
		</div>
	);
}
