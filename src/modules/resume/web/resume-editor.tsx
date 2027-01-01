import type {
	ResumeEntry,
	ResumeEntryListKey,
	ResumeSectionId,
	ResumeTextField,
	ResumeWorkspace,
} from "@dam/domain/resume/resume";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useId } from "react";
import { useM } from "#/lib/locale";

const inputClass =
	"w-full rounded-lg border border-(--chip-line) bg-(--surface) px-2.5 py-1.5 text-xs text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)/60";
const iconButtonClass =
	"inline-flex h-7 w-7 items-center justify-center rounded-md border border-(--chip-line) bg-(--chip-bg) text-(--ink-soft) transition hover:border-(--sakura)/50 hover:text-(--ink) disabled:opacity-35";

const BASIC_FIELDS: {
	key: ResumeTextField;
	label: (m: ReturnType<typeof useM>) => string;
}[] = [
	{ key: "name", label: (m) => m.resume_field_name() },
	{ key: "title", label: (m) => m.resume_field_title() },
	{ key: "location", label: (m) => m.resume_field_location() },
	{ key: "phone", label: (m) => m.resume_field_phone() },
	{ key: "email", label: (m) => m.resume_field_email() },
	{ key: "website", label: (m) => m.resume_field_website() },
];

const ENTRY_LISTS: ResumeEntryListKey[] = [
	"experience",
	"projects",
	"education",
];

function sectionName(m: ReturnType<typeof useM>, id: ResumeSectionId): string {
	switch (id) {
		case "basic":
			return m.resume_section_basic();
		case "summary":
			return m.resume_section_summary();
		case "experience":
			return m.resume_section_experience();
		case "projects":
			return m.resume_section_projects();
		case "education":
			return m.resume_section_education();
		case "skills":
			return m.resume_section_skills();
	}
}

function Field({
	label,
	value,
	multiline,
	rows = 3,
	placeholder,
	onChange,
}: {
	label: string;
	value: string;
	multiline?: boolean;
	rows?: number;
	placeholder?: string;
	onChange: (value: string) => void;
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
			{multiline ? (
				<textarea
					id={id}
					className={`${inputClass} resize-y leading-5`}
					rows={rows}
					value={value}
					placeholder={placeholder}
					onChange={(event) => onChange(event.target.value)}
				/>
			) : (
				<input
					id={id}
					className={inputClass}
					type="text"
					value={value}
					placeholder={placeholder}
					onChange={(event) => onChange(event.target.value)}
				/>
			)}
		</div>
	);
}

export interface ResumeEditorProps {
	workspace: ResumeWorkspace;
	onFieldChange: (field: ResumeTextField, value: string) => void;
	onEntryChange: (
		list: ResumeEntryListKey,
		id: string,
		field: keyof Omit<ResumeEntry, "id">,
		value: string,
	) => void;
	onEntryAdd: (list: ResumeEntryListKey) => void;
	onEntryRemove: (list: ResumeEntryListKey, id: string) => void;
	onMoveSection: (id: ResumeSectionId, delta: -1 | 1) => void;
}

export function ResumeEditor({
	workspace,
	onFieldChange,
	onEntryChange,
	onEntryAdd,
	onEntryRemove,
	onMoveSection,
}: ResumeEditorProps) {
	const m = useM();
	const { data, sectionOrder, skillsMode } = workspace;
	const entryFields: {
		key: keyof Omit<ResumeEntry, "id">;
		label: string;
		multiline?: boolean;
	}[] = [
		{ key: "title", label: m.resume_field_entry_title() },
		{ key: "subtitle", label: m.resume_field_entry_subtitle() },
		{ key: "date", label: m.resume_field_entry_date() },
		{
			key: "detail",
			label: m.resume_field_entry_detail(),
			multiline: true,
		},
	];

	return (
		<div className="flex flex-col gap-3">
			{sectionOrder.map((sectionId, index) => (
				<section
					key={sectionId}
					className="island-shell rounded-xl p-4"
					data-section={sectionId}
				>
					<div className="mb-3 flex items-center justify-between gap-2 border-b border-(--chip-line) pb-2">
						<h2 className="display-title text-sm font-bold text-(--ink)">
							{sectionName(m, sectionId)}
						</h2>
						<div className="flex items-center gap-1">
							<button
								type="button"
								className={iconButtonClass}
								disabled={index === 0}
								aria-label={m.resume_move_up()}
								title={m.resume_move_up()}
								onClick={() => onMoveSection(sectionId, -1)}
							>
								<ArrowUp size={13} aria-hidden="true" />
							</button>
							<button
								type="button"
								className={iconButtonClass}
								disabled={index === sectionOrder.length - 1}
								aria-label={m.resume_move_down()}
								title={m.resume_move_down()}
								onClick={() => onMoveSection(sectionId, 1)}
							>
								<ArrowDown size={13} aria-hidden="true" />
							</button>
						</div>
					</div>

					{sectionId === "basic" && (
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
					)}

					{sectionId === "summary" && (
						<Field
							label={m.resume_field_summary()}
							value={data.summary}
							multiline
							rows={4}
							onChange={(value) => onFieldChange("summary", value)}
						/>
					)}

					{sectionId === "skills" &&
						(skillsMode === "keywords" ? (
							<Field
								label={m.resume_field_skills()}
								value={data.skills}
								multiline
								rows={2}
								placeholder={m.resume_placeholder_skills()}
								onChange={(value) => onFieldChange("skills", value)}
							/>
						) : (
							<Field
								label={m.resume_field_skills_detail()}
								value={data.skillsDetail}
								multiline
								rows={5}
								placeholder={m.resume_placeholder_skills_detail()}
								onChange={(value) => onFieldChange("skillsDetail", value)}
							/>
						))}

					{ENTRY_LISTS.includes(sectionId as ResumeEntryListKey) && (
						<EntryListEditor
							entries={data[sectionId as ResumeEntryListKey]}
							fields={entryFields}
							hint={m.resume_field_entry_detail_hint()}
							removeLabel={m.resume_remove_entry()}
							addLabel={m.resume_add_entry()}
							onChange={(id, field, value) =>
								onEntryChange(sectionId as ResumeEntryListKey, id, field, value)
							}
							onRemove={(id) =>
								onEntryRemove(sectionId as ResumeEntryListKey, id)
							}
							onAdd={() => onEntryAdd(sectionId as ResumeEntryListKey)}
						/>
					)}
				</section>
			))}
		</div>
	);
}

function EntryListEditor({
	entries,
	fields,
	hint,
	removeLabel,
	addLabel,
	onChange,
	onRemove,
	onAdd,
}: {
	entries: ResumeEntry[];
	fields: {
		key: keyof Omit<ResumeEntry, "id">;
		label: string;
		multiline?: boolean;
	}[];
	hint: string;
	removeLabel: string;
	addLabel: string;
	onChange: (
		id: string,
		field: keyof Omit<ResumeEntry, "id">,
		value: string,
	) => void;
	onRemove: (id: string) => void;
	onAdd: () => void;
}) {
	return (
		<div className="flex flex-col gap-3">
			{entries.map((entry, index) => (
				<div
					key={entry.id}
					className="rounded-lg border border-(--chip-line) bg-(--surface)/60 p-3"
				>
					<div className="mb-2 flex items-center justify-between">
						<span className="font-mono text-[0.62rem] text-(--ink-soft)">
							#{index + 1}
						</span>
						<button
							type="button"
							className={`${iconButtonClass} text-(--sakura-deep)`}
							aria-label={removeLabel}
							title={removeLabel}
							onClick={() => onRemove(entry.id)}
						>
							<Trash2 size={13} aria-hidden="true" />
						</button>
					</div>
					<div className="grid gap-2.5 sm:grid-cols-2">
						{fields.map((field) => (
							<div
								key={field.key}
								className={field.multiline ? "sm:col-span-2" : undefined}
							>
								<Field
									label={field.label}
									value={entry[field.key]}
									multiline={field.multiline}
									rows={3}
									placeholder={field.multiline ? hint : undefined}
									onChange={(value) => onChange(entry.id, field.key, value)}
								/>
							</div>
						))}
					</div>
				</div>
			))}
			<button
				type="button"
				onClick={onAdd}
				className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-(--chip-line) bg-(--chip-bg) px-3 py-2 text-xs text-(--ink-soft) transition hover:border-(--sakura)/50 hover:text-(--ink)"
			>
				<Plus size={13} aria-hidden="true" />
				{addLabel}
			</button>
		</div>
	);
}
