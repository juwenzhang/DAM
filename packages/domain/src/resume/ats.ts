import type {
	ResumeData,
	ResumeEntry,
	ResumeSectionId,
	ResumeSkillsMode,
} from "./resume";

export type AtsStatus = "pass" | "warn" | "fail";
export type AtsCheckId =
	| "identity"
	| "contact"
	| "email"
	| "content"
	| "symbols"
	| "order"
	| "pages"
	| "duplicates";

export type AtsDetailId =
	| "identity_ok"
	| "identity_missing"
	| "contact_ok"
	| "contact_missing"
	| "email_ok"
	| "email_invalid"
	| "content_ok"
	| "content_sparse"
	| "symbols_ok"
	| "symbols_found"
	| "order_ok"
	| "order_bad"
	| "pages_ok"
	| "pages_too_many"
	| "duplicates_ok"
	| "duplicates_found";

export interface AtsCheck {
	id: AtsCheckId;
	status: AtsStatus;
	detail: AtsDetailId;
	count?: number;
}

export interface AtsReport {
	score: number;
	checks: AtsCheck[];
	atsText: string;
	passed: boolean;
}

export type ResumeLocale = "zh-CN" | "en";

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

const RISKY_SYMBOLS = /[★◆■▪☑✅❖]/g;

const clean = (value: string): string =>
	String(value ?? "")
		.replace(/\s+/g, " ")
		.trim();
const lines = (value: string): string[] =>
	String(value ?? "")
		.split("\n")
		.map((line) => clean(line).replace(/^[-*]\s+/, ""))
		.filter(Boolean);

function entryLines(entry: ResumeEntry): string[] {
	const heading = [entry.title, entry.subtitle, entry.date]
		.map(clean)
		.filter(Boolean)
		.join(" | ");
	return [heading, ...lines(entry.detail).map((line) => `- ${line}`)].filter(
		Boolean,
	);
}

/** 生成单栏、线性、可复制的 ATS 纯文本简历 */
export function buildAtsText(
	data: ResumeData,
	sectionOrder: readonly ResumeSectionId[],
	skillsMode: ResumeSkillsMode = "detailed",
	locale: ResumeLocale = "zh-CN",
): string {
	const labels = SECTION_LABELS[locale];
	const blocks: string[] = [];

	for (const sectionId of sectionOrder) {
		if (sectionId === "basic") {
			blocks.push(
				[
					clean(data.name),
					clean(data.title),
					[data.location, data.phone, data.email, data.website]
						.map(clean)
						.filter(Boolean)
						.join(" | "),
				]
					.filter(Boolean)
					.join("\n"),
			);
		} else if (sectionId === "summary" && clean(data.summary)) {
			blocks.push(`${labels.summary}\n${clean(data.summary)}`);
		} else if (sectionId === "experience" && data.experience.length) {
			const entries = data.experience.flatMap(entryLines);
			blocks.push(`${labels.experience}\n${entries.join("\n")}`);
		} else if (sectionId === "internship" && data.internships.length) {
			const entries = data.internships.flatMap(entryLines);
			blocks.push(`${labels.internship}\n${entries.join("\n")}`);
		} else if (sectionId === "projects" && data.projects.length) {
			const entries = data.projects.flatMap(entryLines);
			blocks.push(`${labels.projects}\n${entries.join("\n")}`);
		} else if (sectionId === "education" && data.education.length) {
			const entries = data.education.flatMap(entryLines);
			blocks.push(`${labels.education}\n${entries.join("\n")}`);
		} else if (sectionId === "skills") {
			const skills =
				skillsMode === "detailed"
					? lines(data.skillsDetail)
					: String(data.skills ?? "")
							.split(/[、,，]/)
							.map(clean)
							.filter(Boolean);
			if (skills.length) {
				blocks.push(
					`${labels.skills}\n${skills.map((line) => `- ${line}`).join("\n")}`,
				);
			}
		}
	}

	return blocks.filter(Boolean).join("\n\n").trim();
}

/** 8 项 ATS 低风险检查：100 分扣分制，fail 扣 20，warn 扣 7 */
export function validateAtsResume(
	data: ResumeData,
	sectionOrder: readonly ResumeSectionId[],
	skillsMode: ResumeSkillsMode = "detailed",
	pageCount = 1,
	locale: ResumeLocale = "zh-CN",
): AtsReport {
	const atsText = buildAtsText(data, sectionOrder, skillsMode, locale);
	const checks: AtsCheck[] = [];
	const add = (
		id: AtsCheckId,
		status: AtsStatus,
		detail: AtsDetailId,
		count?: number,
	) =>
		checks.push({
			id,
			status,
			detail,
			...(count === undefined ? {} : { count }),
		});

	const hasIdentity = Boolean(clean(data.name) && clean(data.title));
	add(
		"identity",
		hasIdentity ? "pass" : "fail",
		hasIdentity ? "identity_ok" : "identity_missing",
	);

	const hasContact = Boolean(clean(data.phone) && clean(data.email));
	add(
		"contact",
		hasContact ? "pass" : "fail",
		hasContact ? "contact_ok" : "contact_missing",
	);

	const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(clean(data.email));
	add(
		"email",
		emailValid ? "pass" : "warn",
		emailValid ? "email_ok" : "email_invalid",
	);

	const substantive = [
		data.summary,
		data.skillsDetail,
		...data.experience.map((item) => item.detail),
		...data.internships.map((item) => item.detail),
		...data.projects.map((item) => item.detail),
	].filter((item) => clean(item)).length;
	add(
		"content",
		substantive >= 3 ? "pass" : "warn",
		substantive >= 3 ? "content_ok" : "content_sparse",
	);

	const riskyCount = atsText.match(RISKY_SYMBOLS)?.length ?? 0;
	add(
		"symbols",
		riskyCount ? "warn" : "pass",
		riskyCount ? "symbols_found" : "symbols_ok",
		riskyCount || undefined,
	);

	const orderOk = sectionOrder[0] === "basic";
	add("order", orderOk ? "pass" : "warn", orderOk ? "order_ok" : "order_bad");

	add(
		"pages",
		pageCount <= 2 ? "pass" : "warn",
		pageCount <= 2 ? "pages_ok" : "pages_too_many",
		pageCount,
	);

	const blocks = atsText.split(/\n\n+/).filter(Boolean);
	const duplicateBlocks = blocks.filter(
		(block, index, values) => values.indexOf(block) !== index,
	).length;
	const bodyLines = atsText
		.split("\n")
		.map(clean)
		.filter((line) => line.length >= 12);
	const duplicateLines = bodyLines.filter(
		(line, index, values) => values.indexOf(line) !== index,
	).length;
	const duplicateCount = duplicateBlocks + duplicateLines;
	add(
		"duplicates",
		duplicateCount ? "fail" : "pass",
		duplicateCount ? "duplicates_found" : "duplicates_ok",
		duplicateCount || undefined,
	);

	const score = Math.max(
		0,
		checks.reduce(
			(total, item) =>
				total - (item.status === "fail" ? 20 : item.status === "warn" ? 7 : 0),
			100,
		),
	);
	return {
		score,
		checks,
		atsText,
		passed: checks.every((item) => item.status !== "fail"),
	};
}
