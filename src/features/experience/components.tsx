import { ExternalLink } from "lucide-react";
import { Badge } from "#/components/ui/badge";
import { Card } from "#/components/ui/card";
import {
	type ExperienceEntry,
	type ExperienceType,
	formatDateRange,
	localizeExperienceEntry,
} from "#/data/experience";
import { type Messages, useLocale, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";

export type ExperienceFilterKey = ExperienceType | "all";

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

function getFilterOptions(m: Messages) {
	return [
		{ key: "all", label: m.experience_type_all() },
		{ key: "full-time", label: m.experience_type_full_time() },
		{ key: "internship", label: m.experience_type_internship() },
		{ key: "part-time", label: m.experience_type_part_time() },
		{ key: "contract", label: m.experience_type_contract() },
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

	return (
		<Card className="feature-card island-shell hud-corners rounded-2xl">
			<div className="flex flex-col gap-5 p-6 md:flex-row md:p-7">
				<div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-(--chip-line) bg-(--chip-bg)">
					{localized.companyLogo ? (
						<img
							src={localized.companyLogo}
							alt={`${localized.company} logo`}
							className="h-full w-full object-cover"
						/>
					) : (
						<span
							className="display-title text-lg font-bold text-(--sakura)"
							aria-hidden="true"
						>
							{localized.company.slice(0, 1)}
						</span>
					)}
				</div>

				<div className="flex-1">
					<div className="flex flex-wrap items-start justify-between gap-3">
						<div>
							<h3 className="display-title text-lg font-bold text-(--ink)">
								{localized.role}
							</h3>
							<p className="mt-1 font-mono text-xs text-(--ink-soft)">
								{localized.company}
								{localized.department && ` · ${localized.department}`}
								{localized.location && ` · ${localized.location}`}
							</p>
						</div>
						<Badge
							variant="outline"
							className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.7rem] tracking-[0.12em] text-(--sakura) uppercase"
						>
							{getTypeLabel(localized.type, m)}
						</Badge>
					</div>

					<p className="mt-3 font-mono text-xs text-(--sakura)">
						{formatDateRange(localized, m.common_present())}
					</p>
					<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
						{localized.summary}
					</p>

					{localized.highlights.length > 0 && (
						<ul className="mt-4 space-y-1.5">
							{localized.highlights.map((highlight) => (
								<li
									key={highlight}
									className="flex gap-2 text-sm leading-7 text-(--ink-soft)"
								>
									<span className="text-(--sakura-deep)" aria-hidden="true">
										▸
									</span>
									<span>{highlight}</span>
								</li>
							))}
						</ul>
					)}

					<div className="mt-5 flex flex-wrap items-center gap-2 border-t border-(--line) pt-4">
						{localized.techStack.map((tech) => (
							<Badge
								key={tech}
								variant="outline"
								className="border-(--line) font-mono text-[0.7rem] text-(--ink-soft)"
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
								className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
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

/** 垂直时间线：发光轴线 + 节点，比纯卡片堆叠更有叙事感 */
export function ExperienceTimeline({
	entries,
}: {
	entries: ExperienceEntry[];
}) {
	if (entries.length === 0) return <ExperienceEmpty />;

	return (
		<div className="relative">
			<span
				aria-hidden="true"
				className="absolute top-3 bottom-3 left-2 w-px bg-[linear-gradient(180deg,transparent,var(--sakura-deep)_18%,var(--sakura-deep)_82%,transparent)]"
			/>
			<ul className="space-y-8">
				{entries.map((entry) => (
					<li key={entry.id} className="relative pl-10 md:pl-12">
						<span
							aria-hidden="true"
							className="absolute top-8 left-0 flex h-4 w-4 items-center justify-center"
						>
							<span className="h-2.5 w-2.5 rounded-full bg-(--sakura) shadow-[0_0_10px_var(--sakura-glow)]" />
						</span>
						<ExperienceCard entry={entry} />
					</li>
				))}
			</ul>
		</div>
	);
}
