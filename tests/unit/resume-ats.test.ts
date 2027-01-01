import { buildAtsText, validateAtsResume } from "@dam/domain/resume/ats";
import {
	createEmptyResume,
	RESUME_SECTION_IDS,
} from "@dam/domain/resume/resume";
import { describe, expect, test } from "@rstest/core";

function completeResume() {
	const data = createEmptyResume();
	return {
		...data,
		name: "Alice",
		title: "Backend Engineer",
		phone: "13800138000",
		email: "alice@example.com",
		summary: "Builds reliable distributed systems.",
		skills: "TypeScript、Rust、Redis",
		skillsDetail: "Languages: TypeScript\nInfra: Docker",
		experience: [
			{
				id: "exp-1",
				title: "Acme",
				subtitle: "Engineer",
				date: "2024.01 — Present",
				detail: "Cut P99 latency by 40%\nOwned API gateway",
			},
		],
		internships: [
			{
				id: "intern-1",
				title: "InternCo",
				subtitle: "Intern",
				date: "2023.06 — 2023.09",
				detail: "Improved build speed by 30%",
			},
		],
		projects: [
			{
				id: "proj-1",
				title: "RagKit",
				subtitle: "Core dev",
				date: "2024.06 — 2024.12",
				detail: "Built hybrid retrieval",
			},
		],
		education: [
			{
				id: "edu-1",
				title: "Example University",
				subtitle: "BSc",
				date: "2020 — 2024",
				detail: "",
			},
		],
	};
}

describe("buildAtsText", () => {
	test("follows section order and emits linear single-column text", () => {
		const text = buildAtsText(completeResume(), [...RESUME_SECTION_IDS]);
		expect(text.indexOf("Alice")).toBeLessThan(text.indexOf("个人简介"));
		expect(text.indexOf("工作经历")).toBeLessThan(text.indexOf("项目经历"));
		expect(text.indexOf("项目经历")).toBeLessThan(text.indexOf("教育经历"));
		expect(text).toContain("- Cut P99 latency by 40%");
	});

	test("renders the internship section with normalized bullets", () => {
		const data = completeResume();
		data.internships[0].detail =
			"- Improved build speed by 30%\n- Fixed flaky CI";
		const text = buildAtsText(data, [...RESUME_SECTION_IDS], "detailed", "en");
		expect(text).toContain("INTERNSHIP\nInternCo | Intern | 2023.06 — 2023.09");
		expect(text).toContain("- Improved build speed by 30%");
		expect(text).not.toContain("- - Improved");
		expect(text.indexOf("EXPERIENCE")).toBeLessThan(text.indexOf("INTERNSHIP"));
	});

	test("switching skills mode controls keyword vs detailed output", () => {
		const data = completeResume();
		const keywords = buildAtsText(data, ["skills"], "keywords", "en");
		const detailed = buildAtsText(data, ["skills"], "detailed", "en");
		expect(keywords).toContain("TypeScript");
		expect(keywords).not.toContain("Languages:");
		expect(detailed).toContain("Languages: TypeScript");
		expect(detailed).toContain("SKILLS");
	});
});

describe("validateAtsResume", () => {
	test("a complete resume passes all checks with 100 points", () => {
		const report = validateAtsResume(completeResume(), [...RESUME_SECTION_IDS]);
		expect(report.score).toBe(100);
		expect(report.passed).toBe(true);
		expect(report.checks.every((item) => item.status === "pass")).toBe(true);
	});

	test("missing identity and contact are hard failures", () => {
		const report = validateAtsResume(createEmptyResume(), [
			...RESUME_SECTION_IDS,
		]);
		expect(report.passed).toBe(false);
		expect(report.checks.find((item) => item.id === "identity")?.status).toBe(
			"fail",
		);
		expect(report.checks.find((item) => item.id === "contact")?.status).toBe(
			"fail",
		);
		expect(report.score).toBe(46);
	});

	test("warns on decorative symbols, bad order and excessive pages", () => {
		const data = completeResume();
		data.summary = "★ Senior engineer ◆";
		const report = validateAtsResume(
			data,
			["summary", "basic", ...RESUME_SECTION_IDS.slice(2)],
			"detailed",
			3,
		);
		expect(report.checks.find((item) => item.id === "symbols")?.detail).toBe(
			"symbols_found",
		);
		expect(report.checks.find((item) => item.id === "order")?.status).toBe(
			"warn",
		);
		expect(report.checks.find((item) => item.id === "pages")?.detail).toBe(
			"pages_too_many",
		);
		expect(report.score).toBe(79);
	});

	test("fails on duplicate sections", () => {
		const data = completeResume();
		data.projects.push({ ...data.projects[0], id: "proj-2" });
		const report = validateAtsResume(data, [...RESUME_SECTION_IDS]);
		expect(report.passed).toBe(false);
		expect(report.checks.find((item) => item.id === "duplicates")?.status).toBe(
			"fail",
		);
	});
});
