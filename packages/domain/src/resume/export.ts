import type { ResumeLocale } from "./ats";
import { serializeResumeMarkdown } from "./markdown";
import type {
	ResumeData,
	ResumeEntry,
	ResumeSectionId,
	ResumeWorkspace,
} from "./resume";
import { getResumeSectionGuide } from "./sop";

const SECTION_LABELS: Record<ResumeLocale, Record<ResumeSectionId, string>> = {
	"zh-CN": {
		basic: "基本信息",
		summary: "个人简介",
		experience: "工作经历",
		internship: "实习经历",
		projects: "项目经历",
		education: "教育经历",
		skills: "专业技能",
	},
	en: {
		basic: "BASIC INFO",
		summary: "SUMMARY",
		experience: "EXPERIENCE",
		internship: "INTERNSHIP",
		projects: "PROJECTS",
		education: "EDUCATION",
		skills: "SKILLS",
	},
};

function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function renderInline(value: string): string {
	return escapeHtml(value)
		.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
		.replace(/`([^`]+)`/g, "<code>$1</code>");
}

function lines(value: string): string[] {
	return value
		.split("\n")
		.map((line) => line.trim().replace(/^[-*]\s+/, ""))
		.filter(Boolean);
}

function renderEntries(entries: ResumeEntry[]): string {
	return entries
		.map((entry) => {
			const heading = [entry.title, entry.subtitle, entry.date]
				.map((item) => item.trim())
				.filter(Boolean);
			const bullets = lines(entry.detail);
			if (!heading.length && !bullets.length) return "";
			return `<article class="entry">${
				heading.length
					? `<div class="entry-head">${heading
							.map((item, index) =>
								index === 2
									? `<span class="date">${escapeHtml(item)}</span>`
									: `<span class="${index === 0 ? "title" : "subtitle"}">${escapeHtml(item)}</span>`,
							)
							.join("")}</div>`
					: ""
			}${
				bullets.length
					? `<ul>${bullets.map((line) => `<li>${renderInline(line)}</li>`).join("")}</ul>`
					: ""
			}</article>`;
		})
		.filter(Boolean)
		.join("");
}

function renderSection(
	id: ResumeSectionId,
	data: ResumeData,
	skillsMode: ResumeWorkspace["skillsMode"],
	locale: ResumeLocale,
): string {
	const label = SECTION_LABELS[locale][id];
	if (id === "basic") {
		const contacts = [data.location, data.phone, data.email, data.website]
			.map((item) => item.trim())
			.filter(Boolean);
		return `<header class="basic"><h1>${escapeHtml(data.name)}</h1>${
			data.title.trim()
				? `<p class="headline">${escapeHtml(data.title)}</p>`
				: ""
		}${
			contacts.length
				? `<p class="contacts">${contacts.map((c) => `<span>${escapeHtml(c)}</span>`).join("")}</p>`
				: ""
		}</header>`;
	}
	if (id === "summary") {
		if (!data.summary.trim()) return "";
		const paragraphs = lines(data.summary)
			.map((line) => `<p>${renderInline(line)}</p>`)
			.join("");
		return `<section><h2>${escapeHtml(label)}</h2>${paragraphs}</section>`;
	}
	if (id === "skills") {
		const skills =
			skillsMode === "detailed"
				? lines(data.skillsDetail)
				: data.skills
						.split(/[、,，\n]/)
						.map((line) => line.trim())
						.filter(Boolean);
		if (!skills.length) return "";
		return `<section><h2>${escapeHtml(label)}</h2><ul>${skills
			.map((line) => `<li>${renderInline(line.replace(/^[-*]\s+/, ""))}</li>`)
			.join("")}</ul></section>`;
	}
	const key =
		id === "experience"
			? "experience"
			: id === "internship"
				? "internships"
				: id === "projects"
					? "projects"
					: "education";
	const body = renderEntries(data[key]);
	return body ? `<section><h2>${escapeHtml(label)}</h2>${body}</section>` : "";
}

/** 生成自包含、无脚本、可直接打印为 A4 PDF 的 HTML 简历 */
export function renderResumeHtml(
	workspace: ResumeWorkspace,
	locale: ResumeLocale,
): string {
	const body = workspace.sectionOrder
		.map((id) =>
			renderSection(id, workspace.data, workspace.skillsMode, locale),
		)
		.filter(Boolean)
		.join("\n");
	return `<!doctype html>
<html lang="${locale}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(workspace.data.name || "Resume")}</title>
<style>
@page { size: A4; margin: 0; }
* { box-sizing: border-box; }
body { margin: 0; background: #fff; color: #1f2429; font: 8.8pt/1.42 "Noto Sans SC", "PingFang SC", "Microsoft YaHei", sans-serif; }
.sheet { width: 210mm; min-height: 297mm; padding: 11mm 14mm; }
.basic { margin-bottom: 9px; padding-bottom: 7px; border-bottom: 1.5px solid #283747; text-align: center; }
h1 { margin: 0; font-size: 17pt; color: #283747; }
.headline { margin: 2px 0 0; font-size: 9.5pt; font-weight: 600; }
.contacts { margin: 5px 0 0; font-size: 8.2pt; color: #4d5761; }
.contacts span:not(:last-child)::after { content: "·"; margin: 0 10px; color: #9aa3ad; }
section { margin-top: 9px; }
h2 { margin: 0 0 5px; padding-bottom: 2px; border-bottom: 1px solid #d7dde4; font-size: 9.5pt; color: #283747; }
p { margin: 0 0 2px; }
ul { margin: 2px 0 0; padding-left: 14px; }
li { margin-bottom: 1px; }
.entry { margin-bottom: 6px; break-inside: avoid; }
.entry-head { display: flex; flex-wrap: wrap; align-items: baseline; gap: 2px 8px; }
.title { font-weight: 700; }
.subtitle { font-weight: 500; }
.date { margin-left: auto; font-family: ui-monospace, monospace; font-size: 8pt; color: #636d77; }
code { font-family: ui-monospace, monospace; background: #f1f3f6; padding: 0 3px; }
</style>
</head>
<body><main class="sheet">${body}</main></body>
</html>`;
}

/** 返回指定板块 + 校招/社招的 SOP 案例，供 MCP 写作时直接引用 */
export function getResumeExampleForSection(
	sectionId: ResumeSectionId,
	audience: ResumeWorkspace["audience"],
	locale: ResumeLocale,
): string {
	return getResumeSectionGuide(sectionId, audience, locale).exampleMarkdown;
}

export { serializeResumeMarkdown };
