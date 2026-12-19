import { ExternalLink } from "lucide-react";
import { Badge } from "#/components/ui/badge";
import { Card } from "#/components/ui/card";
import {
	EXPERIENCE_TYPE_LABEL,
	type ExperienceEntry,
	type ExperienceType,
	formatDateRange,
} from "#/data/experience";
import { cn } from "#/lib/utils";

export type ExperienceFilterKey = ExperienceType | "all";

const FILTER_OPTIONS: Array<{ key: ExperienceFilterKey; label: string }> = [
	{ key: "all", label: "全部" },
	{ key: "full-time", label: "全职" },
	{ key: "internship", label: "实习" },
	{ key: "part-time", label: "兼职" },
	{ key: "contract", label: "合同" },
];

export function ExperienceFilter({
	active,
	onChange,
}: {
	active: ExperienceFilterKey;
	onChange: (key: ExperienceFilterKey) => void;
}) {
	return (
		<fieldset className="flex flex-wrap gap-2 border-0 p-0">
			<legend className="sr-only">经历类型筛选</legend>
			{FILTER_OPTIONS.map(({ key, label }) => (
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
	return (
		<Card className="feature-card island-shell hud-corners rounded-2xl">
			<div className="flex flex-col gap-5 p-6 md:flex-row md:p-7">
				<div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-(--chip-line) bg-(--chip-bg)">
					{entry.companyLogo ? (
						<img
							src={entry.companyLogo}
							alt={`${entry.company} logo`}
							className="h-full w-full object-cover"
						/>
					) : (
						<span
							className="display-title text-lg font-bold text-(--sakura)"
							aria-hidden="true"
						>
							{entry.company.slice(0, 1)}
						</span>
					)}
				</div>

				<div className="flex-1">
					<div className="flex flex-wrap items-start justify-between gap-3">
						<div>
							<h3 className="display-title text-lg font-bold text-(--ink)">
								{entry.role}
							</h3>
							<p className="mt-1 font-mono text-xs text-(--ink-soft)">
								{entry.company}
								{entry.department && ` · ${entry.department}`}
								{entry.location && ` · ${entry.location}`}
							</p>
						</div>
						<Badge
							variant="outline"
							className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.7rem] tracking-[0.12em] text-(--sakura) uppercase"
						>
							{EXPERIENCE_TYPE_LABEL[entry.type]}
						</Badge>
					</div>

					<p className="mt-3 font-mono text-xs text-(--sakura)">
						{formatDateRange(entry)}
					</p>
					<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
						{entry.summary}
					</p>

					{entry.highlights.length > 0 && (
						<ul className="mt-4 space-y-1.5">
							{entry.highlights.map((highlight) => (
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
						{entry.techStack.map((tech) => (
							<Badge
								key={tech}
								variant="outline"
								className="border-(--line) font-mono text-[0.7rem] text-(--ink-soft)"
							>
								{tech}
							</Badge>
						))}
						{entry.links.map((link) => (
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
	return (
		<div className="island-shell hud-corners rounded-2xl p-10 text-center">
			<p className="display-title text-lg font-bold text-(--ink)">
				该类型下暂无经历
			</p>
			<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
				换一个筛选条件，或去 src/data/experience.ts 补充数据。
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
