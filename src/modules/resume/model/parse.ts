import {
	createDefaultWorkspace,
	normalizeSectionOrder,
	RESUME_AUDIENCES,
	RESUME_SECTION_IDS,
	RESUME_SKILLS_MODES,
	RESUME_TEMPLATES,
	RESUME_VERSION,
	type ResumeWorkspace,
} from "@dam/domain/resume/resume";
import { z } from "zod";

const resumeEntrySchema = z.object({
	id: z.string(),
	title: z.string(),
	subtitle: z.string(),
	date: z.string(),
	detail: z.string(),
});

const resumeDataSchema = z.object({
	name: z.string(),
	title: z.string(),
	location: z.string(),
	phone: z.string(),
	email: z.string(),
	website: z.string(),
	summary: z.string(),
	skills: z.string(),
	skillsDetail: z.string(),
	experience: z.array(resumeEntrySchema),
	internships: z.array(resumeEntrySchema).default([]),
	projects: z.array(resumeEntrySchema),
	education: z.array(resumeEntrySchema),
});

const resumeWorkspaceSchema = z.object({
	version: z.literal(RESUME_VERSION),
	data: resumeDataSchema,
	template: z.enum(RESUME_TEMPLATES),
	skillsMode: z.enum(RESUME_SKILLS_MODES),
	audience: z.enum(RESUME_AUDIENCES).default("campus"),
	sectionOrder: z.array(z.enum(RESUME_SECTION_IDS)),
});

/** 解析 localStorage / 导入 JSON，兼容只含 ResumeData 的旧备份 */
export function parseResumeWorkspace(raw: unknown): ResumeWorkspace | null {
	if (typeof raw !== "object" || raw === null) return null;
	const workspace = resumeWorkspaceSchema.safeParse(raw);
	if (workspace.success) {
		return {
			...workspace.data,
			sectionOrder: normalizeSectionOrder(workspace.data.sectionOrder),
		};
	}
	const data = resumeDataSchema.safeParse(raw);
	if (data.success) {
		return { ...createDefaultWorkspace(), data: data.data };
	}
	return null;
}
