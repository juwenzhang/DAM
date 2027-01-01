import type { ResumeLocale } from "@dam/domain/resume/ats";
import {
	filterResumeCommands,
	getResumeCommandTemplate,
	type ResumeCommandId,
} from "@dam/domain/resume/markdown";
import type {
	ResumeAudience,
	ResumeSectionId,
} from "@dam/domain/resume/resume";
import { Command } from "lucide-react";
import { type KeyboardEvent, useId, useRef, useState } from "react";
import { useM } from "#/lib/locale";

const inputClass =
	"w-full rounded-lg border border-(--chip-line) bg-(--surface) px-2.5 py-2 text-xs leading-5 text-(--ink) outline-none placeholder:text-(--ink-soft)/50 focus:border-(--sakura)/60";

interface PaletteState {
	start: number;
	query: string;
}

function findSlashQuery(value: string, cursor: number): PaletteState | null {
	const before = value.slice(0, cursor);
	const lineStart = before.lastIndexOf("\n") + 1;
	const line = before.slice(lineStart);
	const match = /\/([^\s/]*)$/.exec(line);
	if (!match) return null;
	return { start: lineStart + match.index, query: match[1] };
}

export function MarkdownField({
	label,
	value,
	onChange,
	rows = 5,
	placeholder,
	audience,
	locale,
	sectionId,
	commandHint,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	rows?: number;
	placeholder?: string;
	audience: ResumeAudience;
	locale: ResumeLocale;
	sectionId?: ResumeSectionId;
	commandHint: string;
}) {
	const m = useM();
	const id = useId();
	const textareaRef = useRef<HTMLTextAreaElement>(null);
	const [palette, setPalette] = useState<PaletteState | null>(null);
	const [activeIndex, setActiveIndex] = useState(0);
	const query = palette?.query ?? "";
	const commands = palette ? filterResumeCommands(query) : [];

	const applyCommand = (commandId: ResumeCommandId, start: number) => {
		const textarea = textareaRef.current;
		const cursor = textarea?.selectionStart ?? value.length;
		const before = value.slice(0, start);
		const after = value.slice(cursor);
		const template = getResumeCommandTemplate(
			commandId,
			audience,
			locale,
			sectionId,
		);
		const lead = before && !before.endsWith("\n") ? "\n" : "";
		const tail = after && !template.endsWith("\n") ? "\n" : "";
		const insert = `${lead}${template}${tail}`;
		const next = `${before}${insert}${after}`;
		const nextCursor = before.length + insert.length;
		setPalette(null);
		onChange(next);
		requestAnimationFrame(() => {
			textareaRef.current?.focus();
			textareaRef.current?.setSelectionRange(nextCursor, nextCursor);
		});
	};

	const openPalette = () => {
		const textarea = textareaRef.current;
		const cursor = textarea?.selectionStart ?? value.length;
		const before = value.slice(0, cursor);
		const prefix =
			before && !before.endsWith("\n") && !before.endsWith(" ") ? "\n" : "";
		const next = `${before}${prefix}/${value.slice(cursor)}`;
		const nextCursor = before.length + prefix.length + 1;
		setPalette({ start: before.length + prefix.length, query: "" });
		setActiveIndex(0);
		onChange(next);
		requestAnimationFrame(() => {
			textareaRef.current?.focus();
			textareaRef.current?.setSelectionRange(nextCursor, nextCursor);
		});
	};

	const handleChange = (next: string, cursor: number) => {
		onChange(next);
		setPalette(findSlashQuery(next, cursor));
		setActiveIndex(0);
	};

	const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (!palette || commands.length === 0) return;
		if (event.key === "Escape") {
			event.preventDefault();
			setPalette(null);
			return;
		}
		if (event.key === "ArrowDown") {
			event.preventDefault();
			setActiveIndex((index) => (index + 1) % commands.length);
			return;
		}
		if (event.key === "ArrowUp") {
			event.preventDefault();
			setActiveIndex(
				(index) => (index - 1 + commands.length) % commands.length,
			);
			return;
		}
		if (event.key === "Enter" || event.key === "Tab") {
			event.preventDefault();
			applyCommand(commands[activeIndex]?.id ?? commands[0].id, palette.start);
		}
	};

	return (
		<div className="relative block">
			<div className="mb-1 flex items-center justify-between gap-2">
				<label
					htmlFor={id}
					className="font-mono text-[0.62rem] tracking-[0.08em] text-(--ink-soft)"
				>
					{label}
				</label>
				<button
					type="button"
					className="inline-flex items-center gap-1 rounded border border-(--chip-line) bg-(--chip-bg) px-1.5 py-0.5 font-mono text-[0.58rem] text-(--ink-soft) transition hover:border-(--sakura)/50 hover:text-(--ink)"
					onClick={openPalette}
					title={commandHint}
				>
					<Command size={10} aria-hidden="true" />/
				</button>
			</div>
			<textarea
				ref={textareaRef}
				id={id}
				className={`${inputClass} resize-y font-mono`}
				rows={rows}
				value={value}
				placeholder={placeholder}
				onChange={(event) =>
					handleChange(event.target.value, event.target.selectionStart)
				}
				onKeyDown={handleKeyDown}
				onClick={(event) =>
					setPalette(
						findSlashQuery(
							event.currentTarget.value,
							event.currentTarget.selectionStart,
						),
					)
				}
			/>
			{palette && commands.length > 0 && (
				<div
					role="listbox"
					aria-label={m.resume_cmd_palette_title()}
					className="absolute right-0 bottom-full left-0 z-30 mb-1 max-h-56 overflow-y-auto rounded-lg border border-(--sakura)/40 bg-(--surface) p-1 shadow-xl"
				>
					<p className="px-2 py-1 font-mono text-[0.58rem] tracking-[0.06em] text-(--ink-soft)">
						{commandHint}
					</p>
					{commands.map((command, index) => (
						<button
							key={command.id}
							type="button"
							role="option"
							aria-selected={index === activeIndex}
							className={`flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition ${
								index === activeIndex
									? "bg-(--sakura)/15 text-(--ink)"
									: "text-(--ink-soft) hover:bg-(--chip-bg)"
							}`}
							onMouseDown={(event) => event.preventDefault()}
							onClick={() => applyCommand(command.id, palette.start)}
						>
							<code className="shrink-0 font-mono text-[0.62rem] text-(--sakura)">
								{command.command}
							</code>
							<span className="min-w-0 flex-1">
								<span className="font-medium">{command.label[locale]}</span>
								<span className="ml-2 text-[0.62rem] opacity-70">
									{command.description[locale]}
								</span>
							</span>
						</button>
					))}
				</div>
			)}
		</div>
	);
}
