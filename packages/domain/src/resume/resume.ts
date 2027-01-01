export const RESUME_TEMPLATES = [
	"classic",
	"engineering",
	"sidebar",
	"minimal",
] as const;
export type ResumeTemplate = (typeof RESUME_TEMPLATES)[number];

export const RESUME_SECTION_IDS = [
	"basic",
	"summary",
	"experience",
	"projects",
	"education",
	"skills",
] as const;
export type ResumeSectionId = (typeof RESUME_SECTION_IDS)[number];

export const RESUME_SKILLS_MODES = ["keywords", "detailed"] as const;
export type ResumeSkillsMode = (typeof RESUME_SKILLS_MODES)[number];

export const RESUME_VERSION = 1;
export const RESUME_STORAGE_KEY = "dam-resume-workspace-v1";
export const RESUME_HISTORY_LIMIT = 50;

export interface ResumeEntry {
	id: string;
	title: string;
	subtitle: string;
	date: string;
	detail: string;
}

export interface ResumeData {
	name: string;
	title: string;
	location: string;
	phone: string;
	email: string;
	website: string;
	summary: string;
	skills: string;
	skillsDetail: string;
	experience: ResumeEntry[];
	projects: ResumeEntry[];
	education: ResumeEntry[];
}

export type ResumeTextField = {
	[K in keyof ResumeData]: ResumeData[K] extends string ? K : never;
}[keyof ResumeData];
export type ResumeEntryListKey = "experience" | "projects" | "education";

export interface ResumeWorkspace {
	version: typeof RESUME_VERSION;
	data: ResumeData;
	template: ResumeTemplate;
	skillsMode: ResumeSkillsMode;
	sectionOrder: ResumeSectionId[];
}

export function createEntryId(): string {
	return `entry-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createEmptyEntry(): ResumeEntry {
	return {
		id: createEntryId(),
		title: "",
		subtitle: "",
		date: "",
		detail: "",
	};
}

export function createEmptyResume(): ResumeData {
	return {
		name: "",
		title: "",
		location: "",
		phone: "",
		email: "",
		website: "",
		summary: "",
		skills: "",
		skillsDetail: "",
		experience: [],
		projects: [],
		education: [],
	};
}

export function createDefaultWorkspace(): ResumeWorkspace {
	return {
		version: RESUME_VERSION,
		data: createEmptyResume(),
		template: "classic",
		skillsMode: "detailed",
		sectionOrder: [...RESUME_SECTION_IDS],
	};
}

export function normalizeSectionOrder(
	order: readonly ResumeSectionId[],
): ResumeSectionId[] {
	const seen = new Set<ResumeSectionId>();
	const result: ResumeSectionId[] = [];
	for (const id of order) {
		if (RESUME_SECTION_IDS.includes(id) && !seen.has(id)) {
			seen.add(id);
			result.push(id);
		}
	}
	for (const id of RESUME_SECTION_IDS) {
		if (!seen.has(id)) result.push(id);
	}
	return result;
}

export function cloneWorkspace(workspace: ResumeWorkspace): ResumeWorkspace {
	return {
		...workspace,
		sectionOrder: [...workspace.sectionOrder],
		data: {
			...workspace.data,
			experience: workspace.data.experience.map((item) => ({ ...item })),
			projects: workspace.data.projects.map((item) => ({ ...item })),
			education: workspace.data.education.map((item) => ({ ...item })),
		},
	};
}
