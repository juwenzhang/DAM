import { describe, expect, test } from "@rstest/core";
import type { ExperienceEntry } from "#/modules/experience/domain/experience";
import {
	buildExperienceEntries,
	EXPERIENCE_ENTRIES,
	EXPERIENCE_SEED_ENTRIES,
} from "#/modules/experience/seed/experience.seed";
import type { ProjectSeed } from "#/modules/projects/domain/project";

const emptyStar = { situation: "", task: "", action: "", result: "" };

describe("experience seed", () => {
	test("CQUPT seed carries the official university link", () => {
		const cqupt = EXPERIENCE_SEED_ENTRIES.find(
			(entry) => entry.id === "campus-cqupt-hongyan-2024",
		);
		expect(cqupt?.links).toEqual([
			{ label: "Cqupt", url: "https://www.cqupt.edu.cn/" },
		]);
	});

	test("derives project entries from project seeds", () => {
		const project: ProjectSeed = {
			owner: "acme",
			repo: "demo",
			title: "Demo Tool",
			description: "A demo project",
			descriptionEn: "A demo project in English",
			startDate: "2024-03",
			endDate: "2024-09",
			techStack: ["TypeScript", "Rust"],
			star: emptyStar,
		};
		const entries = buildExperienceEntries([project], []);

		expect(entries).toHaveLength(1);
		expect(entries[0]).toMatchObject({
			id: "project-acme-demo-2024-03",
			category: "project",
			company: "acme/demo",
			companyEn: "acme/demo",
			role: "Demo Tool",
			roleEn: "Demo Tool",
			startDate: "2024-03",
			endDate: "2024-09",
			summary: "A demo project",
			summaryEn: "A demo project in English",
			techStack: ["TypeScript", "Rust"],
			relatedProjectIds: ["acme/demo"],
			links: [{ label: "GitHub", url: "https://github.com/acme/demo" }],
		});
	});

	test("uses repo fallback text when project title and description are absent", () => {
		const entries = buildExperienceEntries(
			[
				{
					owner: "acme",
					repo: "bare",
					startDate: "2024-01",
					endDate: null,
					techStack: [],
					star: emptyStar,
				},
			],
			[],
		);
		expect(entries[0].role).toBe("bare");
		expect(entries[0].summary).toBe("bare 开源项目");
		expect(entries[0].summaryEn).toBe("bare 开源项目");
		expect(entries[0].endDate).toBeNull();
	});

	test("sorts by start date descending, with ongoing entries first on ties", () => {
		const base: ExperienceEntry[] = [
			{
				id: "older",
				category: "work",
				company: "Older",
				companyLogo: "",
				role: "Role",
				department: "",
				location: "",
				startDate: "2023-01",
				endDate: "2024-01",
				summary: "",
				highlights: [],
				techStack: [],
				relatedProjectIds: [],
				links: [],
			},
			{
				id: "ongoing",
				category: "campus",
				company: "Ongoing",
				companyLogo: "",
				role: "Role",
				department: "",
				location: "",
				startDate: "2024-01",
				endDate: null,
				summary: "",
				highlights: [],
				techStack: [],
				relatedProjectIds: [],
				links: [],
			},
			{
				id: "closed",
				category: "github",
				company: "Closed",
				companyLogo: "",
				role: "Role",
				department: "",
				location: "",
				startDate: "2024-01",
				endDate: "2024-12",
				summary: "",
				highlights: [],
				techStack: [],
				relatedProjectIds: [],
				links: [],
			},
		];
		const entries = buildExperienceEntries([], base);
		expect(entries.map((entry) => entry.id)).toEqual([
			"ongoing",
			"closed",
			"older",
		]);
	});

	test("EXPERIENCE_ENTRIES contains both base and derived project entries", () => {
		expect(EXPERIENCE_ENTRIES.length).toBeGreaterThan(
			EXPERIENCE_SEED_ENTRIES.length,
		);
		expect(
			EXPERIENCE_ENTRIES.some((entry) => entry.category === "project"),
		).toBe(true);
		expect(
			EXPERIENCE_ENTRIES.some((entry) => entry.category === "campus"),
		).toBe(true);
	});
});
