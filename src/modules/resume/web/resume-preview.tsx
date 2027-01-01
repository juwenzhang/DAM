import type { ResumeLocale } from "@dam/domain/resume/ats";
import type {
	ResumeData,
	ResumeEntry,
	ResumeSectionId,
	ResumeWorkspace,
} from "@dam/domain/resume/resume";
import { useEffect, useRef } from "react";
import { type Messages, useM } from "#/lib/locale";

const SECTION_MARKS: Record<ResumeSectionId, string> = {
	basic: "01",
	summary: "02",
	experience: "03",
	projects: "04",
	education: "05",
	skills: "06",
};

function sectionTitle(m: Messages, id: ResumeSectionId): string {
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

function EntryList({ entries }: { entries: ResumeEntry[] }) {
	return (
		<div className="resume-entry-list">
			{entries.map((entry) => {
				const heading = [entry.title, entry.subtitle, entry.date]
					.map((item) => item.trim())
					.filter(Boolean);
				const bullets = entry.detail
					.split("\n")
					.map((line) => line.trim())
					.filter(Boolean);
				if (!heading.length && !bullets.length) return null;
				return (
					<article className="resume-entry" key={entry.id}>
						{heading.length > 0 && (
							<div className="resume-entry-head">
								{entry.title.trim() && (
									<span className="resume-entry-title">{entry.title}</span>
								)}
								{entry.subtitle.trim() && (
									<span className="resume-entry-subtitle">
										{entry.subtitle}
									</span>
								)}
								{entry.date.trim() && (
									<span className="resume-entry-date">{entry.date}</span>
								)}
							</div>
						)}
						{bullets.length > 0 && (
							<ul className="resume-entry-bullets">
								{bullets.map((line) => (
									<li key={`${entry.id}-${line}`}>{line}</li>
								))}
							</ul>
						)}
					</article>
				);
			})}
		</div>
	);
}

function BasicSection({ data }: { data: ResumeData }) {
	const contacts = [data.location, data.phone, data.email, data.website]
		.map((item) => item.trim())
		.filter(Boolean);
	return (
		<header className="resume-basic">
			{data.name.trim() && <h1 className="resume-name">{data.name}</h1>}
			{data.title.trim() && <p className="resume-headline">{data.title}</p>}
			{contacts.length > 0 && (
				<p className="resume-contacts">
					{contacts.map((item) => (
						<span key={item}>{item}</span>
					))}
				</p>
			)}
		</header>
	);
}

function SectionBlock({
	id,
	workspace,
}: {
	id: ResumeSectionId;
	workspace: ResumeWorkspace;
}) {
	const m = useM();
	const { data, skillsMode } = workspace;
	if (id === "basic") return <BasicSection data={data} />;
	if (id === "summary" && !data.summary.trim()) return null;
	if (id === "experience" && !data.experience.length) return null;
	if (id === "projects" && !data.projects.length) return null;
	if (id === "education" && !data.education.length) return null;
	if (id === "skills") {
		const skills =
			skillsMode === "detailed"
				? data.skillsDetail
						.split("\n")
						.map((line) => line.trim())
						.filter(Boolean)
				: data.skills
						.split(/[、,，\n]/)
						.map((line) => line.trim())
						.filter(Boolean);
		if (!skills.length) return null;
		return (
			<section className="resume-section" data-section="skills">
				<h2 className="resume-section-title">
					<span className="resume-section-mark">{SECTION_MARKS.skills}</span>
					{sectionTitle(m, "skills")}
				</h2>
				<ul className="resume-skills-list">
					{skills.map((line) => (
						<li key={line}>{line}</li>
					))}
				</ul>
			</section>
		);
	}
	return (
		<section className="resume-section" data-section={id}>
			<h2 className="resume-section-title">
				<span className="resume-section-mark">{SECTION_MARKS[id]}</span>
				{sectionTitle(m, id)}
			</h2>
			{id === "summary" && <p className="resume-summary">{data.summary}</p>}
			{id === "experience" && <EntryList entries={data.experience} />}
			{id === "projects" && <EntryList entries={data.projects} />}
			{id === "education" && <EntryList entries={data.education} />}
		</section>
	);
}

export function ResumePreview({
	workspace,
	locale,
	atsMode,
	onHeightChange,
}: {
	workspace: ResumeWorkspace;
	locale: ResumeLocale;
	atsMode: boolean;
	onHeightChange?: (height: number) => void;
}) {
	const m = useM();
	const sheetRef = useRef<HTMLDivElement>(null);

	useEffect(() => {
		const el = sheetRef.current;
		if (!el || !onHeightChange) return;
		const report = () => onHeightChange(el.scrollHeight);
		const observer = new ResizeObserver(report);
		observer.observe(el);
		report();
		return () => observer.disconnect();
	}, [onHeightChange]);

	const template = atsMode ? "minimal" : workspace.template;
	const isSidebar = template === "sidebar";
	const sidebarSections = new Set<ResumeSectionId>(["basic", "skills"]);
	const leftOrder = workspace.sectionOrder.filter((id) =>
		sidebarSections.has(id),
	);
	const rightOrder = workspace.sectionOrder.filter(
		(id) => !sidebarSections.has(id),
	);
	const hasContent = Boolean(
		workspace.data.name.trim() ||
			workspace.data.summary.trim() ||
			workspace.data.experience.length ||
			workspace.data.projects.length ||
			workspace.data.education.length ||
			workspace.data.skills.trim() ||
			workspace.data.skillsDetail.trim(),
	);

	return (
		<div
			ref={sheetRef}
			className="resume-sheet"
			data-template={template}
			data-ats={atsMode ? "true" : "false"}
			lang={locale}
		>
			{!hasContent && (
				<p className="resume-empty-hint">{m.resume_empty_preview()}</p>
			)}
			{isSidebar ? (
				<div className="resume-sidebar-grid">
					<div className="resume-sidebar-aside">
						{leftOrder.map((id) => (
							<SectionBlock key={id} id={id} workspace={workspace} />
						))}
					</div>
					<div className="resume-sidebar-main">
						{rightOrder.map((id) => (
							<SectionBlock key={id} id={id} workspace={workspace} />
						))}
					</div>
				</div>
			) : (
				workspace.sectionOrder.map((id) => (
					<SectionBlock key={id} id={id} workspace={workspace} />
				))
			)}
		</div>
	);
}
