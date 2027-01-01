import { renderResumeHtml } from "@dam/domain/resume/export";
import {
	applyResumeSectionExample,
	filterResumeCommands,
	getResumeCommandTemplate,
	parseResumeMarkdown,
	RESUME_SLASH_COMMANDS,
	serializeResumeMarkdown,
} from "@dam/domain/resume/markdown";
import {
	createDefaultWorkspace,
	RESUME_SECTION_IDS,
} from "@dam/domain/resume/resume";
import {
	getResumeAudienceGuide,
	getResumeSectionGuide,
} from "@dam/domain/resume/sop";
import { describe, expect, test } from "@rstest/core";

function sampleWorkspace() {
	const workspace = createDefaultWorkspace();
	workspace.data = {
		...workspace.data,
		name: "Alex",
		title: "Full-stack Engineer",
		phone: "13800138000",
		email: "alex@example.com",
		summary: "Builds reliable tools.",
		skills: "TypeScript、React",
		skillsDetail: "- Languages: TypeScript\n- Frontend: React",
		internships: [
			{
				id: "intern-1",
				title: "Tencent",
				subtitle: "Intern",
				date: "2026.02 — 2026.09",
				detail: "- Shipped Vue + Node.js features",
			},
		],
	};
	return workspace;
}

describe("resume markdown serialization", () => {
	test("round-trips structured data including internships", () => {
		const workspace = sampleWorkspace();
		const markdown = serializeResumeMarkdown(workspace, "zh-CN");
		expect(markdown).toContain("# 基本信息");
		expect(markdown).toContain("# 实习经历");
		expect(markdown).toContain("## Tencent | Intern | 2026.02 — 2026.09");

		const parsed = parseResumeMarkdown(
			markdown,
			createDefaultWorkspace(),
			"zh-CN",
		);
		expect(parsed.data.name).toBe("Alex");
		expect(parsed.data.email).toBe("alex@example.com");
		expect(parsed.data.summary).toBe("Builds reliable tools.");
		expect(parsed.data.internships).toHaveLength(1);
		expect(parsed.data.internships[0]?.title).toBe("Tencent");
		expect(parsed.data.internships[0]?.subtitle).toBe("Intern");
		expect(parsed.data.internships[0]?.detail).toContain(
			"Shipped Vue + Node.js features",
		);
		expect(parsed.sectionOrder).toEqual(workspace.sectionOrder);
	});

	test("applies a section example without touching other sections", () => {
		const workspace = sampleWorkspace();
		const guide = getResumeSectionGuide("internship", "experienced", "zh-CN");
		const next = applyResumeSectionExample(
			workspace,
			"internship",
			guide.exampleMarkdown,
			"zh-CN",
		);
		expect(next.data.name).toBe("Alex");
		expect(next.data.internships.length).toBeGreaterThan(0);
		expect(next.data.internships[0]?.title).not.toBe("Tencent");
	});
});

describe("resume slash commands", () => {
	test("filters commands by name and supplies audience-specific templates", () => {
		expect(filterResumeCommands("/star").map((item) => item.id)).toEqual([
			"star",
		]);
		expect(filterResumeCommands("量化").length).toBeGreaterThan(0);
		expect(RESUME_SLASH_COMMANDS.some((item) => item.id === "example")).toBe(
			true,
		);
		const campus = getResumeCommandTemplate("impact", "campus", "zh-CN");
		const experienced = getResumeCommandTemplate(
			"impact",
			"experienced",
			"zh-CN",
		);
		expect(campus).toContain("参与");
		expect(experienced).toContain("主导");
	});
});

describe("resume SOP and HTML export", () => {
	test("provides distinct campus and experienced guidance per section", () => {
		const campus = getResumeAudienceGuide("campus", "zh-CN");
		const experienced = getResumeAudienceGuide("experienced", "zh-CN");
		expect(campus.priorityOrder.indexOf("internship")).toBeLessThan(
			campus.priorityOrder.indexOf("experience"),
		);
		expect(experienced.priorityOrder.indexOf("experience")).toBeLessThan(
			experienced.priorityOrder.indexOf("internship"),
		);
		for (const id of RESUME_SECTION_IDS) {
			const guide = getResumeSectionGuide(id, "campus", "en");
			expect(guide.steps.length).toBeGreaterThan(0);
			expect(guide.exampleMarkdown.length).toBeGreaterThan(0);
		}
	});

	test("exports escaped, script-free printable HTML", () => {
		const workspace = sampleWorkspace();
		workspace.data.name = "<script>alert(1)</script>";
		const html = renderResumeHtml(workspace, "en");
		expect(html).toContain("<!doctype html>");
		expect(html).toContain("INTERNSHIP");
		expect(html).toContain("&lt;script&gt;");
		expect(html).not.toContain("<script>");
	});
});
