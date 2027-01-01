import { buildAtsText, validateAtsResume } from "@dam/domain/resume/ats";
import { serializeResumeMarkdown } from "@dam/domain/resume/markdown";
import {
	cloneWorkspace,
	createDefaultWorkspace,
	createEmptyEntry,
	createEmptyResume,
	RESUME_HISTORY_LIMIT,
	RESUME_SKILLS_MODES,
	RESUME_STORAGE_KEY,
	RESUME_TEMPLATES,
	type ResumeEntry,
	type ResumeEntryListKey,
	type ResumeSectionId,
	type ResumeSkillsMode,
	type ResumeTemplate,
	type ResumeTextField,
	type ResumeWorkspace,
} from "@dam/domain/resume/resume";
import { Link } from "@tanstack/react-router";
import {
	ArrowLeft,
	Check,
	Download,
	FileDown,
	FileJson,
	FileText,
	Redo2,
	RotateCcw,
	Sparkles,
	Undo2,
	Upload,
} from "lucide-react";
import {
	type ChangeEvent,
	useCallback,
	useEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { useLocale, useM } from "#/lib/locale";
import { parseResumeWorkspace } from "../model/parse";
import { buildResumeFromSiteProfile } from "../seed/resume-seed";
import {
	deleteResumeDraftFn,
	getResumeDraftFn,
	saveResumeDraftFn,
} from "./functions";
import { ResumeAtsPanel } from "./resume-ats-panel";
import {
	applyExampleToWorkspace,
	ResumeMarkdownEditor,
	type ResumeNavKey,
	ResumeSectionEditor,
	ResumeSectionSidebar,
	ResumeSopPanel,
} from "./resume-editor";
import { ResumePreview } from "./resume-preview";
import "./resume.css";

const ghostButtonClass =
	"inline-flex items-center justify-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1.5 text-xs text-(--ink-soft) transition hover:border-(--sakura)/50 hover:text-(--ink) disabled:cursor-not-allowed disabled:opacity-40";
const primaryButtonClass =
	"inline-flex items-center justify-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--sakura)/15 px-3 py-1.5 text-xs font-medium text-(--ink) transition hover:bg-(--sakura)/25";

type NoticeKey =
	| "resume_status_imported"
	| "resume_status_import_failed"
	| "resume_status_loaded"
	| "resume_status_cleared"
	| "resume_status_copied"
	| "resume_status_copy_failed"
	| "resume_status_exported"
	| "resume_status_cloud_loaded"
	| "resume_status_cloud_failed"
	| "resume_status_markdown_applied"
	| "resume_status_example_applied";

function downloadFile(filename: string, content: string, mime: string): void {
	const blob = new Blob([content], { type: mime });
	const url = URL.createObjectURL(blob);
	const anchor = document.createElement("a");
	anchor.href = url;
	anchor.download = filename;
	anchor.click();
	URL.revokeObjectURL(url);
}

function templateLabel(
	m: ReturnType<typeof useM>,
	template: ResumeTemplate,
): string {
	switch (template) {
		case "classic":
			return m.resume_template_classic();
		case "engineering":
			return m.resume_template_engineering();
		case "sidebar":
			return m.resume_template_sidebar();
		case "minimal":
			return m.resume_template_minimal();
	}
}

function noticeText(m: ReturnType<typeof useM>, key: NoticeKey | null): string {
	switch (key) {
		case "resume_status_imported":
			return m.resume_status_imported();
		case "resume_status_import_failed":
			return m.resume_status_import_failed();
		case "resume_status_loaded":
			return m.resume_status_loaded();
		case "resume_status_cleared":
			return m.resume_status_cleared();
		case "resume_status_copied":
			return m.resume_status_copied();
		case "resume_status_copy_failed":
			return m.resume_status_copy_failed();
		case "resume_status_exported":
			return m.resume_status_exported();
		case "resume_status_cloud_loaded":
			return m.resume_status_cloud_loaded();
		case "resume_status_cloud_failed":
			return m.resume_status_cloud_failed();
		case "resume_status_markdown_applied":
			return m.resume_status_markdown_applied();
		case "resume_status_example_applied":
			return m.resume_status_example_applied();
		default:
			return "";
	}
}

export function ResumeStudio() {
	const m = useM();
	const locale = useLocale();
	const [workspace, setWorkspace] = useState<ResumeWorkspace>(
		createDefaultWorkspace,
	);
	const workspaceRef = useRef(workspace);
	const [past, setPast] = useState<ResumeWorkspace[]>([]);
	const [future, setFuture] = useState<ResumeWorkspace[]>([]);
	const [hydrated, setHydrated] = useState(false);
	const [cloudReady, setCloudReady] = useState(false);
	const [signedIn, setSignedIn] = useState(false);
	const [saveState, setSaveState] = useState<"idle" | "saving" | "saved">(
		"idle",
	);
	const [notice, setNotice] = useState<NoticeKey | null>(null);
	const [active, setActive] = useState<ResumeNavKey>("basic");
	const [sopSection, setSopSection] = useState<ResumeSectionId>("basic");
	const [atsMode, setAtsMode] = useState(false);
	const [sheetHeight, setSheetHeight] = useState(1123);

	useEffect(() => {
		try {
			const raw = window.localStorage.getItem(RESUME_STORAGE_KEY);
			if (raw) {
				const parsed = parseResumeWorkspace(JSON.parse(raw));
				if (parsed) {
					workspaceRef.current = parsed;
					setWorkspace(parsed);
				}
			}
		} catch {
			// 本地数据损坏时忽略，使用默认空白工作区
		}
		setHydrated(true);
	}, []);

	useEffect(() => {
		if (!hydrated) return;
		let cancelled = false;
		void getResumeDraftFn()
			.then((result) => {
				if (cancelled) return;
				setSignedIn(result.signedIn);
				if (result.signedIn && result.workspace) {
					workspaceRef.current = result.workspace;
					setWorkspace(result.workspace);
					setSaveState("saved");
					setNotice("resume_status_cloud_loaded");
				} else if (result.signedIn) {
					void saveResumeDraftFn({ data: workspaceRef.current })
						.then((saved) => {
							if (saved.saved) setSaveState("saved");
						})
						.catch(() => setNotice("resume_status_cloud_failed"));
				}
			})
			.catch(() => {
				if (!cancelled) setNotice("resume_status_cloud_failed");
			})
			.finally(() => {
				if (!cancelled) setCloudReady(true);
			});
		return () => {
			cancelled = true;
		};
	}, [hydrated]);

	useEffect(() => {
		if (!hydrated || !cloudReady) return;
		setSaveState("saving");
		const localTimer = window.setTimeout(() => {
			try {
				window.localStorage.setItem(
					RESUME_STORAGE_KEY,
					JSON.stringify(workspace),
				);
				setSaveState("saved");
			} catch {
				setSaveState("idle");
			}
		}, 350);
		const cloudTimer = signedIn
			? window.setTimeout(() => {
					void saveResumeDraftFn({ data: workspace })
						.then((result) => {
							if (!result.saved) setNotice("resume_status_cloud_failed");
						})
						.catch(() => setNotice("resume_status_cloud_failed"));
				}, 900)
			: undefined;
		return () => {
			window.clearTimeout(localTimer);
			if (cloudTimer !== undefined) window.clearTimeout(cloudTimer);
		};
	}, [workspace, hydrated, cloudReady, signedIn]);

	useEffect(() => {
		if (!notice) return;
		const timer = window.setTimeout(() => setNotice(null), 3200);
		return () => window.clearTimeout(timer);
	}, [notice]);

	const applyChange = useCallback(
		(updater: (current: ResumeWorkspace) => ResumeWorkspace) => {
			const current = workspaceRef.current;
			const next = updater(current);
			if (next === current) return;
			setPast((history) => [
				...history.slice(-(RESUME_HISTORY_LIMIT - 1)),
				cloneWorkspace(current),
			]);
			setFuture([]);
			workspaceRef.current = next;
			setWorkspace(next);
		},
		[],
	);

	const handleUndo = () => {
		if (!past.length) return;
		const previous = past[past.length - 1];
		setPast(past.slice(0, -1));
		setFuture(
			[cloneWorkspace(workspace), ...future].slice(0, RESUME_HISTORY_LIMIT),
		);
		workspaceRef.current = previous;
		setWorkspace(previous);
	};

	const handleRedo = () => {
		if (!future.length) return;
		const next = future[0];
		setFuture(future.slice(1));
		setPast([
			...past.slice(-(RESUME_HISTORY_LIMIT - 1)),
			cloneWorkspace(workspace),
		]);
		workspaceRef.current = next;
		setWorkspace(next);
	};

	const handleFieldChange = useCallback(
		(field: ResumeTextField, value: string) => {
			applyChange((current) => ({
				...current,
				data: { ...current.data, [field]: value },
			}));
		},
		[applyChange],
	);

	const handleEntryChange = useCallback(
		(
			list: ResumeEntryListKey,
			id: string,
			field: keyof Omit<ResumeEntry, "id">,
			value: string,
		) => {
			applyChange((current) => ({
				...current,
				data: {
					...current.data,
					[list]: current.data[list].map((item) =>
						item.id === id ? { ...item, [field]: value } : item,
					),
				},
			}));
		},
		[applyChange],
	);

	const handleEntryAdd = useCallback(
		(list: ResumeEntryListKey) => {
			applyChange((current) => ({
				...current,
				data: {
					...current.data,
					[list]: [...current.data[list], createEmptyEntry()],
				},
			}));
		},
		[applyChange],
	);

	const handleEntryRemove = useCallback(
		(list: ResumeEntryListKey, id: string) => {
			applyChange((current) => ({
				...current,
				data: {
					...current.data,
					[list]: current.data[list].filter((item) => item.id !== id),
				},
			}));
		},
		[applyChange],
	);

	const handleMoveSection = useCallback(
		(id: ResumeSectionId, delta: -1 | 1) => {
			applyChange((current) => {
				const order = [...current.sectionOrder];
				const index = order.indexOf(id);
				const target = index + delta;
				if (index < 0 || target < 0 || target >= order.length) return current;
				[order[index], order[target]] = [order[target], order[index]];
				return { ...current, sectionOrder: order };
			});
		},
		[applyChange],
	);

	const handleTemplateChange = (template: ResumeTemplate) => {
		applyChange((current) => ({ ...current, template }));
	};

	const handleSkillsModeChange = (skillsMode: ResumeSkillsMode) => {
		applyChange((current) => ({ ...current, skillsMode }));
	};

	const handleAudienceChange = useCallback(
		(audience: ResumeWorkspace["audience"]) => {
			applyChange((current) =>
				current.audience === audience ? current : { ...current, audience },
			);
		},
		[applyChange],
	);

	const handleLoadSite = () => {
		applyChange((current) => ({
			...current,
			data: buildResumeFromSiteProfile(locale),
		}));
		setNotice("resume_status_loaded");
	};

	const handleClear = () => {
		applyChange((current) => ({ ...current, data: createEmptyResume() }));
		setNotice("resume_status_cleared");
	};

	const handleDeleteCloudDraft = () => {
		if (!signedIn) return;
		void deleteResumeDraftFn()
			.then((result) => {
				setNotice(
					result.deleted
						? "resume_status_cleared"
						: "resume_status_cloud_failed",
				);
			})
			.catch(() => setNotice("resume_status_cloud_failed"));
	};

	const handleImport = async (event: ChangeEvent<HTMLInputElement>) => {
		const file = event.target.files?.[0];
		event.target.value = "";
		if (!file) return;
		try {
			const parsed = parseResumeWorkspace(JSON.parse(await file.text()));
			if (!parsed) {
				setNotice("resume_status_import_failed");
				return;
			}
			applyChange(() => parsed);
			setNotice("resume_status_imported");
		} catch {
			setNotice("resume_status_import_failed");
		}
	};

	const baseName = () => workspace.data.name.trim() || "resume";

	const handleExportJson = () => {
		downloadFile(
			`${baseName()}.json`,
			JSON.stringify(workspace, null, 2),
			"application/json",
		);
		setNotice("resume_status_exported");
	};

	const handleExportMarkdown = () => {
		downloadFile(
			`${baseName()}.md`,
			serializeResumeMarkdown(workspace, locale),
			"text/markdown;charset=utf-8",
		);
		setNotice("resume_status_exported");
	};

	const handleHeightChange = useCallback((height: number) => {
		setSheetHeight(height);
	}, []);

	const pageCount = Math.max(1, Math.ceil(sheetHeight / 1123));
	const report = useMemo(
		() =>
			validateAtsResume(
				workspace.data,
				workspace.sectionOrder,
				workspace.skillsMode,
				pageCount,
				locale,
			),
		[
			workspace.data,
			workspace.sectionOrder,
			workspace.skillsMode,
			pageCount,
			locale,
		],
	);

	const handleCopyAts = async () => {
		try {
			await navigator.clipboard.writeText(report.atsText);
			setNotice("resume_status_copied");
		} catch {
			setNotice("resume_status_copy_failed");
		}
	};

	const handleDownloadAts = () => {
		downloadFile(
			`${baseName()}-ats.txt`,
			buildAtsText(
				workspace.data,
				workspace.sectionOrder,
				workspace.skillsMode,
				locale,
			),
			"text/plain;charset=utf-8",
		);
	};

	const handleApplyExample = (sectionId: ResumeSectionId, markdown: string) => {
		applyChange((current) =>
			applyExampleToWorkspace(current, sectionId, markdown, locale),
		);
		setNotice("resume_status_example_applied");
		setActive(sectionId);
	};

	return (
		<div className="resume-workbench">
			<header className="resume-workbench-header">
				<div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 px-4 py-2.5 sm:px-6">
					<Link
						to="/tools"
						className="inline-flex items-center gap-1.5 font-mono text-[0.68rem] text-(--ink-soft) no-underline hover:text-(--ink)"
					>
						<ArrowLeft size={13} aria-hidden="true" />
						{m.resume_back_tools()}
					</Link>
					<span className="h-4 w-px bg-(--chip-line)" aria-hidden="true" />
					<div className="min-w-0 flex-1">
						<h1 className="display-title text-sm font-bold text-(--ink)">
							{m.resume_heading()}
						</h1>
						<p className="truncate font-mono text-[0.6rem] text-(--ink-soft)">
							{saveState === "saving"
								? m.resume_status_saving()
								: signedIn
									? m.resume_hint_cloud()
									: m.resume_hint_local()}
							{notice ? ` · ${noticeText(m, notice)}` : ""}
						</p>
					</div>
					<div className="flex flex-wrap items-center gap-1.5">
						<button
							type="button"
							className={ghostButtonClass}
							disabled={!past.length}
							onClick={handleUndo}
							aria-label={m.resume_btn_undo()}
							title={m.resume_btn_undo()}
						>
							<Undo2 size={13} aria-hidden="true" />
						</button>
						<button
							type="button"
							className={ghostButtonClass}
							disabled={!future.length}
							onClick={handleRedo}
							aria-label={m.resume_btn_redo()}
							title={m.resume_btn_redo()}
						>
							<Redo2 size={13} aria-hidden="true" />
						</button>
						<button
							type="button"
							className={ghostButtonClass}
							onClick={handleLoadSite}
						>
							<Sparkles size={13} aria-hidden="true" />
							{m.resume_btn_load_site()}
						</button>
						<button
							type="button"
							className={ghostButtonClass}
							onClick={handleClear}
						>
							<RotateCcw size={13} aria-hidden="true" />
							{m.resume_btn_clear()}
						</button>
						{signedIn && (
							<button
								type="button"
								className={ghostButtonClass}
								onClick={handleDeleteCloudDraft}
							>
								{m.resume_btn_clear_cloud()}
							</button>
						)}
						<label className={ghostButtonClass}>
							<Upload size={13} aria-hidden="true" />
							{m.resume_btn_import_json()}
							<input
								type="file"
								accept=".json,application/json"
								className="sr-only"
								onChange={handleImport}
							/>
						</label>
						<button
							type="button"
							className={ghostButtonClass}
							onClick={handleExportJson}
						>
							<FileJson size={13} aria-hidden="true" />
							{m.resume_btn_export_json()}
						</button>
						<button
							type="button"
							className={ghostButtonClass}
							onClick={handleExportMarkdown}
						>
							<FileText size={13} aria-hidden="true" />
							{m.resume_btn_export_markdown()}
						</button>
						<Link to="/about/projects/mcp/resume" className={ghostButtonClass}>
							{m.resume_mcp_link()}
						</Link>
						<button
							type="button"
							className={primaryButtonClass}
							onClick={() => window.print()}
						>
							<FileDown size={13} aria-hidden="true" />
							{m.resume_btn_print()}
						</button>
					</div>
				</div>
				<div className="mx-auto flex max-w-[1600px] flex-wrap items-center gap-3 border-t border-(--chip-line) px-4 py-1.5 sm:px-6">
					<div className="flex items-center gap-1.5">
						<span className="font-mono text-[0.6rem] text-(--ink-soft)">
							{m.resume_label_template()}
						</span>
						{RESUME_TEMPLATES.map((template) => (
							<button
								key={template}
								type="button"
								className={`${ghostButtonClass} ${workspace.template === template && !atsMode ? "border-(--sakura)/60 text-(--sakura)" : ""}`}
								onClick={() => handleTemplateChange(template)}
							>
								{templateLabel(m, template)}
							</button>
						))}
					</div>
					<div className="flex items-center gap-1.5">
						<span className="font-mono text-[0.6rem] text-(--ink-soft)">
							{m.resume_label_skills_mode()}
						</span>
						{RESUME_SKILLS_MODES.map((mode) => (
							<button
								key={mode}
								type="button"
								className={`${ghostButtonClass} ${workspace.skillsMode === mode ? "border-(--sakura)/60 text-(--sakura)" : ""}`}
								onClick={() => handleSkillsModeChange(mode)}
							>
								{mode === "keywords"
									? m.resume_skills_keywords()
									: m.resume_skills_detailed()}
							</button>
						))}
					</div>
					<button
						type="button"
						className={`${ghostButtonClass} ${atsMode ? "border-(--sakura)/60 text-(--sakura)" : ""}`}
						onClick={() => setAtsMode((prev) => !prev)}
					>
						{atsMode ? (
							<Check size={12} aria-hidden="true" />
						) : (
							<FileText size={12} aria-hidden="true" />
						)}
						{m.resume_label_ats_mode()}
					</button>
					<span className="ml-auto font-mono text-[0.6rem] text-(--ink-soft)">
						{m.resume_page_count({ count: pageCount })}
					</span>
				</div>
			</header>

			<div className="resume-workbench-main">
				<ResumeSectionSidebar
					workspace={workspace}
					active={active}
					locale={locale}
					onSelect={(key) => {
						setActive(key);
						if (key !== "sop" && key !== "markdown" && key !== "ats") {
							setSopSection(key);
						}
					}}
					onMoveSection={handleMoveSection}
					onAudienceChange={handleAudienceChange}
				/>

				<div className="resume-editor-pane">
					{active === "sop" ? (
						<ResumeSopPanel
							workspace={workspace}
							sectionId={sopSection}
							locale={locale}
							onAudienceChange={handleAudienceChange}
							onSelectSection={(id) => {
								setSopSection(id);
								setActive("sop");
							}}
							onApplyExample={handleApplyExample}
						/>
					) : active === "markdown" ? (
						<ResumeMarkdownEditor
							workspace={workspace}
							locale={locale}
							onApply={(next) => {
								applyChange(() => next);
								setNotice("resume_status_markdown_applied");
							}}
							onRegenerate={() => undefined}
						/>
					) : active === "ats" ? (
						<ResumeAtsPanel
							report={report}
							onCopy={handleCopyAts}
							onDownload={handleDownloadAts}
						/>
					) : (
						<ResumeSectionEditor
							workspace={workspace}
							sectionId={active}
							locale={locale}
							onFieldChange={handleFieldChange}
							onEntryChange={handleEntryChange}
							onEntryAdd={handleEntryAdd}
							onEntryRemove={handleEntryRemove}
							onShowSop={() => setActive("sop")}
						/>
					)}
				</div>

				<div className="resume-preview-pane">
					<div className="resume-preview-toolbar">
						<span className="font-mono text-[0.62rem] text-(--ink-soft)">
							{m.resume_label_preview()}
						</span>
						<button
							type="button"
							className={ghostButtonClass}
							onClick={() => window.print()}
						>
							<Download size={12} aria-hidden="true" />
							{m.resume_btn_print()}
						</button>
					</div>
					<ResumePreview
						workspace={workspace}
						locale={locale}
						atsMode={atsMode}
						onHeightChange={handleHeightChange}
					/>
					<p className="resume-preview-hint mt-4 text-center font-mono text-[0.62rem] text-(--ink-soft)">
						{m.resume_print_hint()}
					</p>
				</div>
			</div>
		</div>
	);
}
