import type { ResumeLocale } from "@dam/domain/resume/ats";
import {
	applyResumeSectionExample,
	parseResumeMarkdown,
	serializeResumeMarkdown,
} from "@dam/domain/resume/markdown";
import {
	RESUME_AUDIENCES,
	type ResumeAudience,
	type ResumeEntry,
	type ResumeEntryListKey,
	type ResumeSectionId,
	type ResumeTextField,
	type ResumeWorkspace,
} from "@dam/domain/resume/resume";
import {
	getResumeAudienceGuide,
	getResumeSectionGuide,
	getResumeSectionTip,
	RESUME_AUDIENCE_LABELS,
} from "@dam/domain/resume/sop";
import {
	ArrowDown,
	ArrowUp,
	BookOpen,
	Check,
	ClipboardCheck,
	Code2,
	Copy,
	Plus,
	Sparkles,
	Trash2,
} from "lucide-react";
import { useId, useState } from "react";
import { type Messages, useM } from "#/lib/locale";
import { MarkdownField } from "./markdown-field";

const inputClass =
	"w-full rounded-lg border border-(--chip-line) bg-(--surface) px-2.5 py-1.5 text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)/60";
const iconButtonClass =
	"inline-flex h-6 w-6 items-center justify-center rounded-md border border-(--chip-line) bg-(--chip-bg) text-(--ink-soft) transition hover:border-(--sakura)/50 hover:text-(--ink) disabled:opacity-35";
const chipButtonClass =
	"inline-flex items-center justify-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1.5 text-xs text-(--ink-soft) transition hover:border-(--sakura)/50 hover:text-(--ink) disabled:cursor-not-allowed disabled:opacity-40";

const SECTION_MARKS: Record<ResumeSectionId, string> = {
	basic: "01",
	summary: "02",
	experience: "03",
	internship: "04",
	projects: "05",
	education: "06",
	skills: "07",
};

const ENTRY_LISTS: ResumeEntryListKey[] = [
	"experience",
	"internships",
	"projects",
	"education",
];

const BASIC_FIELDS: {
	key: ResumeTextField;
	label: (m: Messages) => string;
}[] = [
	{ key: "name", label: (m) => m.resume_field_name() },
	{ key: "title", label: (m) => m.resume_field_title() },
	{ key: "location", label: (m) => m.resume_field_location() },
	{ key: "phone", label: (m) => m.resume_field_phone() },
	{ key: "email", label: (m) => m.resume_field_email() },
	{ key: "website", label: (m) => m.resume_field_website() },
];

export function sectionName(m: Messages, id: ResumeSectionId): string {
	switch (id) {
		case "basic":
			return m.resume_section_basic();
		case "summary":
			return m.resume_section_summary();
		case "experience":
			return m.resume_section_experience();
		case "internship":
			return m.resume_section_internship();
		case "projects":
			return m.resume_section_projects();
		case "education":
			return m.resume_section_education();
		case "skills":
			return m.resume_section_skills();
	}
}

function listKeyForSection(id: ResumeSectionId): ResumeEntryListKey | null {
	return ENTRY_LISTS.includes(id as ResumeEntryListKey)
		? (id as ResumeEntryListKey)
		: null;
}

export function isSectionFilled(
	workspace: ResumeWorkspace,
	id: ResumeSectionId,
): boolean {
	const { data } = workspace;
	switch (id) {
		case "basic":
			return Boolean(
				data.name.trim() || data.title.trim() || data.email.trim(),
			);
		case "summary":
			return Boolean(data.summary.trim());
		case "experience":
			return data.experience.some((entry) =>
				[entry.title, entry.subtitle, entry.detail].some((v) => v.trim()),
			);
		case "internship":
			return data.internships.some((entry) =>
				[entry.title, entry.subtitle, entry.detail].some((v) => v.trim()),
			);
		case "projects":
			return data.projects.some((entry) =>
				[entry.title, entry.subtitle, entry.detail].some((v) => v.trim()),
			);
		case "education":
			return data.education.some((entry) =>
				[entry.title, entry.subtitle, entry.detail].some((v) => v.trim()),
			);
		case "skills":
			return Boolean(data.skills.trim() || data.skillsDetail.trim());
	}
}

export type ResumeNavKey = ResumeSectionId | "sop" | "markdown" | "ats";

export function ResumeSectionSidebar({
	workspace,
	active,
	locale,
	onSelect,
	onMoveSection,
	onAudienceChange,
}: {
	workspace: ResumeWorkspace;
	active: ResumeNavKey;
	locale: ResumeLocale;
	onSelect: (key: ResumeNavKey) => void;
	onMoveSection: (id: ResumeSectionId, delta: -1 | 1) => void;
	onAudienceChange: (audience: ResumeAudience) => void;
}) {
	const m = useM();
	return (
		<aside className="resume-nav" aria-label={m.resume_sidebar_sections()}>
			<div className="resume-nav-group">
				<p className="resume-nav-label">{m.resume_label_audience()}</p>
				<div className="resume-audience-switch">
					{RESUME_AUDIENCES.map((audience) => (
						<button
							key={audience}
							type="button"
							className={workspace.audience === audience ? "is-active" : ""}
							onClick={() => onAudienceChange(audience)}
						>
							{RESUME_AUDIENCE_LABELS[locale][audience]}
						</button>
					))}
				</div>
				<p className="resume-nav-hint">{m.resume_audience_hint()}</p>
			</div>

			<div className="resume-nav-group">
				<p className="resume-nav-label">{m.resume_sidebar_sections()}</p>
				<ul className="resume-nav-list">
					{workspace.sectionOrder.map((id, index) => {
						const filled = isSectionFilled(workspace, id);
						return (
							<li className="resume-nav-row" key={id}>
								<button
									type="button"
									className={`resume-nav-item ${active === id ? "is-active" : ""}`}
									data-section={id}
									onClick={() => onSelect(id)}
								>
									<span className="resume-nav-mark">{SECTION_MARKS[id]}</span>
									<span className="resume-nav-title">{sectionName(m, id)}</span>
									<span
										className={`resume-nav-dot ${filled ? "is-filled" : ""}`}
										title={filled ? m.resume_sidebar_done() : undefined}
									/>
								</button>
								<span className="resume-nav-move">
									<button
										type="button"
										aria-label={m.resume_move_up()}
										title={m.resume_move_up()}
										disabled={index === 0}
										onClick={() => onMoveSection(id, -1)}
									>
										<ArrowUp size={11} aria-hidden="true" />
									</button>
									<button
										type="button"
										aria-label={m.resume_move_down()}
										title={m.resume_move_down()}
										disabled={index === workspace.sectionOrder.length - 1}
										onClick={() => onMoveSection(id, 1)}
									>
										<ArrowDown size={11} aria-hidden="true" />
									</button>
								</span>
							</li>
						);
					})}
				</ul>
			</div>

			<div className="resume-nav-group">
				<p className="resume-nav-label">{m.resume_label_tools()}</p>
				<div className="resume-nav-tools">
					<button
						type="button"
						className={`resume-nav-item ${active === "sop" ? "is-active" : ""}`}
						onClick={() => onSelect("sop")}
					>
						<BookOpen size={13} aria-hidden="true" />
						<span className="resume-nav-title">{m.resume_nav_sop()}</span>
					</button>
					<button
						type="button"
						className={`resume-nav-item ${active === "markdown" ? "is-active" : ""}`}
						onClick={() => onSelect("markdown")}
					>
						<Code2 size={13} aria-hidden="true" />
						<span className="resume-nav-title">{m.resume_nav_markdown()}</span>
					</button>
					<button
						type="button"
						className={`resume-nav-item ${active === "ats" ? "is-active" : ""}`}
						onClick={() => onSelect("ats")}
					>
						<ClipboardCheck size={13} aria-hidden="true" />
						<span className="resume-nav-title">{m.resume_tab_ats()}</span>
					</button>
				</div>
			</div>
		</aside>
	);
}

function Field({
	label,
	value,
	onChange,
	placeholder,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
}) {
	const id = useId();
	return (
		<div className="block">
			<label
				htmlFor={id}
				className="mb-1 block font-mono text-[0.62rem] tracking-[0.08em] text-(--ink-soft)"
			>
				{label}
			</label>
			<input
				id={id}
				className={inputClass}
				type="text"
				value={value}
				placeholder={placeholder}
				onChange={(event) => onChange(event.target.value)}
			/>
		</div>
	);
}

export function ResumeSectionEditor({
	workspace,
	sectionId,
	locale,
	onFieldChange,
	onEntryChange,
	onEntryAdd,
	onEntryRemove,
	onShowSop,
}: {
	workspace: ResumeWorkspace;
	sectionId: ResumeSectionId;
	locale: ResumeLocale;
	onFieldChange: (field: ResumeTextField, value: string) => void;
	onEntryChange: (
		list: ResumeEntryListKey,
		id: string,
		field: keyof Omit<ResumeEntry, "id">,
		value: string,
	) => void;
	onEntryAdd: (list: ResumeEntryListKey) => void;
	onEntryRemove: (list: ResumeEntryListKey, id: string) => void;
	onShowSop: () => void;
}) {
	const m = useM();
	const { data, skillsMode, audience } = workspace;
	const tip = getResumeSectionTip(sectionId, audience, locale);
	const listKey = listKeyForSection(sectionId);
	const cmdHint = m.resume_cmd_hint();

	return (
		<div className="flex flex-col gap-3">
			<div className="island-shell rounded-xl px-3.5 py-2.5">
				<div className="flex items-start justify-between gap-2">
					<p className="text-[0.7rem] leading-5 text-(--ink-soft)">
						<span className="mr-1.5 font-mono text-[0.6rem] text-(--sakura)">
							{m.resume_label_section_tip()}
						</span>
						{tip}
					</p>
					<button
						type="button"
						className="shrink-0 font-mono text-[0.6rem] text-(--sakura) underline-offset-2 hover:underline"
						onClick={onShowSop}
					>
						{m.resume_nav_sop()}
					</button>
				</div>
			</div>

			{sectionId === "basic" && (
				<div className="island-shell rounded-xl p-4">
					<div className="grid gap-3 sm:grid-cols-2">
						{BASIC_FIELDS.map(({ key, label }) => (
							<Field
								key={key}
								label={label(m)}
								value={data[key]}
								onChange={(value) => onFieldChange(key, value)}
							/>
						))}
					</div>
				</div>
			)}

			{sectionId === "summary" && (
				<div className="island-shell rounded-xl p-4">
					<MarkdownField
						label={m.resume_field_summary()}
						value={data.summary}
						rows={6}
						placeholder={m.resume_cmd_hint()}
						audience={audience}
						locale={locale}
						sectionId="summary"
						commandHint={cmdHint}
						onChange={(value) => onFieldChange("summary", value)}
					/>
				</div>
			)}

			{sectionId === "skills" && (
				<div className="island-shell rounded-xl p-4">
					{skillsMode === "keywords" ? (
						<MarkdownField
							label={m.resume_field_skills()}
							value={data.skills}
							rows={3}
							placeholder={m.resume_placeholder_skills()}
							audience={audience}
							locale={locale}
							sectionId="skills"
							commandHint={cmdHint}
							onChange={(value) => onFieldChange("skills", value)}
						/>
					) : (
						<MarkdownField
							label={m.resume_field_skills_detail()}
							value={data.skillsDetail}
							rows={7}
							placeholder={m.resume_placeholder_skills_detail()}
							audience={audience}
							locale={locale}
							sectionId="skills"
							commandHint={cmdHint}
							onChange={(value) => onFieldChange("skillsDetail", value)}
						/>
					)}
				</div>
			)}

			{listKey && (
				<div className="flex flex-col gap-3">
					{data[listKey].length === 0 && (
						<p className="island-shell rounded-xl p-4 text-center text-xs text-(--ink-soft)">
							{m.resume_empty_section()}
						</p>
					)}
					{data[listKey].map((entry, index) => (
						<section
							key={entry.id}
							className="island-shell rounded-xl p-4"
							data-entry={index}
						>
							<div className="mb-2.5 flex items-center justify-between border-b border-(--chip-line) pb-2">
								<span className="font-mono text-[0.62rem] text-(--ink-soft)">
									#{index + 1} · {sectionName(m, sectionId)}
								</span>
								<button
									type="button"
									className={`${iconButtonClass} text-(--sakura-deep)`}
									aria-label={m.resume_remove_entry()}
									title={m.resume_remove_entry()}
									onClick={() => onEntryRemove(listKey, entry.id)}
								>
									<Trash2 size={12} aria-hidden="true" />
								</button>
							</div>
							<div className="grid gap-2.5 sm:grid-cols-2">
								<Field
									label={m.resume_field_entry_title()}
									value={entry.title}
									onChange={(value) =>
										onEntryChange(listKey, entry.id, "title", value)
									}
								/>
								<Field
									label={m.resume_field_entry_subtitle()}
									value={entry.subtitle}
									onChange={(value) =>
										onEntryChange(listKey, entry.id, "subtitle", value)
									}
								/>
								<div className="sm:col-span-2">
									<Field
										label={m.resume_field_entry_date()}
										value={entry.date}
										onChange={(value) =>
											onEntryChange(listKey, entry.id, "date", value)
										}
									/>
								</div>
								<div className="sm:col-span-2">
									<MarkdownField
										label={m.resume_field_entry_detail()}
										value={entry.detail}
										rows={5}
										placeholder={m.resume_field_entry_detail_hint()}
										audience={audience}
										locale={locale}
										sectionId={sectionId}
										commandHint={cmdHint}
										onChange={(value) =>
											onEntryChange(listKey, entry.id, "detail", value)
										}
									/>
								</div>
							</div>
						</section>
					))}
					<button
						type="button"
						onClick={() => onEntryAdd(listKey)}
						className={`${chipButtonClass} border-dashed`}
					>
						<Plus size={13} aria-hidden="true" />
						{m.resume_add_entry()}
					</button>
				</div>
			)}
		</div>
	);
}

export function ResumeSopPanel({
	workspace,
	sectionId,
	locale,
	onAudienceChange,
	onSelectSection,
	onApplyExample,
}: {
	workspace: ResumeWorkspace;
	sectionId: ResumeSectionId;
	locale: ResumeLocale;
	onAudienceChange: (audience: ResumeAudience) => void;
	onSelectSection: (id: ResumeSectionId) => void;
	onApplyExample: (id: ResumeSectionId, markdown: string) => void;
}) {
	const m = useM();
	const [copied, setCopied] = useState(false);
	const audience = workspace.audience;
	const guide = getResumeAudienceGuide(audience, locale);
	const sectionGuide = getResumeSectionGuide(sectionId, audience, locale);

	const copyExample = async () => {
		try {
			await navigator.clipboard.writeText(sectionGuide.exampleMarkdown);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1800);
		} catch {
			setCopied(false);
		}
	};

	return (
		<div className="flex flex-col gap-3">
			<div className="island-shell rounded-xl p-4">
				<div className="flex flex-wrap items-center justify-between gap-2">
					<h2 className="display-title text-sm font-bold text-(--ink)">
						{m.resume_sop_title()}
					</h2>
					<div className="resume-audience-switch">
						{RESUME_AUDIENCES.map((item) => (
							<button
								key={item}
								type="button"
								className={audience === item ? "is-active" : ""}
								onClick={() => onAudienceChange(item)}
							>
								{RESUME_AUDIENCE_LABELS[locale][item]}
							</button>
						))}
					</div>
				</div>
				<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
					<span className="mr-1.5 font-mono text-[0.62rem] text-(--sakura)">
						{guide.label}
					</span>
					{guide.positioning}
				</p>
				<p className="mt-1 font-mono text-[0.62rem] text-(--ink-soft)">
					{m.resume_sop_page_target()}：{guide.pageTarget}
				</p>
				<div className="mt-3">
					<p className="resume-nav-label">{m.resume_sop_priority()}</p>
					<div className="mt-1.5 flex flex-wrap gap-1.5">
						{guide.priorityOrder.map((id, index) => (
							<button
								key={id}
								type="button"
								className={`rounded border px-1.5 py-0.5 font-mono text-[0.6rem] transition ${
									id === sectionId
										? "border-(--sakura)/60 bg-(--sakura)/15 text-(--sakura)"
										: "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft) hover:text-(--ink)"
								}`}
								onClick={() => onSelectSection(id)}
							>
								{index + 1}. {sectionName(m, id)}
							</button>
						))}
					</div>
				</div>
				<div className="mt-3 grid gap-3 sm:grid-cols-2">
					<div>
						<p className="resume-nav-label">{m.resume_sop_focus()}</p>
						<ul className="resume-sop-list">
							{guide.focus.map((item) => (
								<li key={item}>{item}</li>
							))}
						</ul>
					</div>
					<div>
						<p className="resume-nav-label">{m.resume_sop_avoid()}</p>
						<ul className="resume-sop-list is-avoid">
							{guide.avoid.map((item) => (
								<li key={item}>{item}</li>
							))}
						</ul>
					</div>
				</div>
			</div>

			<div className="island-shell rounded-xl p-4">
				<div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--chip-line) pb-2">
					<h3 className="display-title text-sm font-bold text-(--ink)">
						{sectionName(m, sectionId)} · {sectionGuide.exampleTitle}
					</h3>
					<div className="flex items-center gap-1.5">
						<button
							type="button"
							className={chipButtonClass}
							onClick={copyExample}
						>
							{copied ? (
								<Check size={12} aria-hidden="true" />
							) : (
								<Copy size={12} aria-hidden="true" />
							)}
							{copied ? m.resume_sop_copied() : m.resume_sop_copy_example()}
						</button>
						<button
							type="button"
							className={chipButtonClass}
							onClick={() =>
								onApplyExample(sectionId, sectionGuide.exampleMarkdown)
							}
						>
							<Sparkles size={12} aria-hidden="true" />
							{m.resume_sop_apply_example()}
						</button>
					</div>
				</div>
				<p className="mt-2.5 text-xs leading-6 text-(--ink-soft)">
					<span className="mr-1.5 font-mono text-[0.62rem] text-(--sakura)">
						{m.resume_sop_goal()}
					</span>
					{sectionGuide.goal}
				</p>
				<div className="mt-2">
					<p className="resume-nav-label">{m.resume_sop_steps()}</p>
					<ol className="resume-sop-steps">
						{sectionGuide.steps.map((step) => (
							<li key={step}>{step}</li>
						))}
					</ol>
				</div>
				<div className="mt-3">
					<p className="resume-nav-label">{m.resume_sop_example()}</p>
					<pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap rounded-lg border border-(--chip-line) bg-(--surface) p-3 font-mono text-[0.68rem] leading-5 text-(--ink)">
						{sectionGuide.exampleMarkdown}
					</pre>
				</div>
				<div className="mt-3">
					<p className="resume-nav-label">{m.resume_sop_checklist()}</p>
					<ul className="resume-sop-tags">
						{sectionGuide.checklist.map((item) => (
							<li key={item}>
								<Check size={11} aria-hidden="true" />
								{item}
							</li>
						))}
					</ul>
				</div>
			</div>
		</div>
	);
}

export function ResumeMarkdownEditor({
	workspace,
	locale,
	onApply,
	onRegenerate,
}: {
	workspace: ResumeWorkspace;
	locale: ResumeLocale;
	onApply: (workspace: ResumeWorkspace) => void;
	onRegenerate: () => void;
}) {
	const m = useM();
	const [text, setText] = useState(() =>
		serializeResumeMarkdown(workspace, locale),
	);
	const [dirty, setDirty] = useState(false);

	return (
		<div className="island-shell rounded-xl p-4">
			<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
				<div>
					<h2 className="display-title text-sm font-bold text-(--ink)">
						{m.resume_nav_markdown()}
					</h2>
					<p className="mt-1 text-[0.68rem] text-(--ink-soft)">
						{m.resume_markdown_hint()}
					</p>
				</div>
				<div className="flex items-center gap-1.5">
					<button
						type="button"
						className={chipButtonClass}
						onClick={() => {
							setText(serializeResumeMarkdown(workspace, locale));
							setDirty(false);
							onRegenerate();
						}}
					>
						{m.resume_btn_reset_markdown()}
					</button>
					<button
						type="button"
						className={`${chipButtonClass} border-(--sakura)/60 text-(--sakura)`}
						onClick={() => {
							onApply(parseResumeMarkdown(text, workspace, locale));
							setDirty(false);
						}}
					>
						<Check size={12} aria-hidden="true" />
						{m.resume_btn_apply_markdown()}
					</button>
				</div>
			</div>
			<MarkdownField
				label=""
				value={text}
				onChange={(value) => {
					setText(value);
					setDirty(true);
				}}
				rows={22}
				placeholder={m.resume_cmd_hint()}
				audience={workspace.audience}
				locale={locale}
				sectionId={workspace.sectionOrder[0]}
				commandHint={m.resume_cmd_hint()}
			/>
			<p className="mt-2 font-mono text-[0.6rem] text-(--ink-soft)">
				{dirty ? m.resume_markdown_unsaved() : m.resume_markdown_synced()}
			</p>
		</div>
	);
}

export function applyExampleToWorkspace(
	workspace: ResumeWorkspace,
	sectionId: ResumeSectionId,
	markdown: string,
	locale: ResumeLocale,
): ResumeWorkspace {
	return applyResumeSectionExample(workspace, sectionId, markdown, locale);
}
