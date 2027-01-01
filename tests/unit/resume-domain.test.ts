import {
	cloneWorkspace,
	createDefaultWorkspace,
	createEmptyEntry,
	normalizeSectionOrder,
	RESUME_STORAGE_KEY,
	RESUME_VERSION,
} from "@dam/domain/resume/resume";
import { describe, expect, test } from "@rstest/core";
import { parseResumeWorkspace } from "#/modules/resume/model/parse";
import { buildResumeFromSiteProfile } from "#/modules/resume/seed/resume-seed";

describe("resume workspace", () => {
	test("parseResumeWorkspace validates a full workspace and fills missing sections", () => {
		const workspace = createDefaultWorkspace();
		const raw = {
			...workspace,
			sectionOrder: ["experience", "basic", "experience"],
		};
		const parsed = parseResumeWorkspace(raw);
		expect(parsed?.version).toBe(RESUME_VERSION);
		expect(parsed?.sectionOrder).toEqual([
			"experience",
			"basic",
			"summary",
			"internship",
			"projects",
			"education",
			"skills",
		]);
	});

	test("parseResumeWorkspace accepts legacy data-only backups", () => {
		const data = {
			name: "Alice",
			title: "Engineer",
			location: "",
			phone: "",
			email: "alice@example.com",
			website: "",
			summary: "",
			skills: "TypeScript",
			skillsDetail: "",
			experience: [],
			projects: [],
			education: [],
		};
		const parsed = parseResumeWorkspace(data);
		expect(parsed?.data.name).toBe("Alice");
		expect(parsed?.template).toBe("classic");
	});

	test("parseResumeWorkspace rejects malformed payloads", () => {
		expect(parseResumeWorkspace(null)).toBeNull();
		expect(parseResumeWorkspace("not json")).toBeNull();
		expect(parseResumeWorkspace({ version: 99, data: {} })).toBeNull();
	});

	test("cloneWorkspace deep-copies entry arrays and section order", () => {
		const workspace = createDefaultWorkspace();
		workspace.data.experience.push(createEmptyEntry());
		workspace.data.internships.push(createEmptyEntry());
		const copy = cloneWorkspace(workspace);
		copy.data.experience[0].title = "Changed";
		copy.data.internships[0].title = "Changed";
		copy.sectionOrder.reverse();
		expect(workspace.data.experience[0].title).toBe("");
		expect(workspace.data.internships[0].title).toBe("");
		expect(workspace.sectionOrder[0]).toBe("basic");
	});

	test("normalizeSectionOrder deduplicates and preserves all sections", () => {
		expect(normalizeSectionOrder([])).toEqual([
			"basic",
			"summary",
			"experience",
			"internship",
			"projects",
			"education",
			"skills",
		]);
	});

	test("storage key is versioned", () => {
		expect(RESUME_STORAGE_KEY).toContain("v1");
	});
});

describe("buildResumeFromSiteProfile", () => {
	test("populates real profile fields without inventing phone or location", () => {
		const data = buildResumeFromSiteProfile("zh-CN");
		expect(data.name).toBe("luhanxin");
		expect(data.email).toContain("@");
		expect(data.website).toContain("github.com");
		expect(data.phone).toBe("");
		expect(data.location).toBe("");
		expect(data.internships.length).toBeGreaterThan(0);
		expect(data.projects.length).toBeGreaterThan(0);
		expect(data.education.length).toBe(1);
	});

	test("localizes labels and dates for English", () => {
		const zh = buildResumeFromSiteProfile("zh-CN");
		const en = buildResumeFromSiteProfile("en");
		expect(en.title).not.toBe(zh.title);
		expect(zh.internships[0]?.title).toBe("腾讯");
		expect(en.internships[0]?.title).toBe("Tencent");
	});
});
