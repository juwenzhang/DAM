import { describe, expect, test } from "@rstest/core";
import {
	EXPERIENCE_CATEGORIES,
	EXPERIENCE_TYPES,
	type ExperienceEntry,
	formatDateRange,
	localizeExperienceEntry,
} from "#/modules/experience/domain/experience";

function makeEntry(overrides: Partial<ExperienceEntry> = {}): ExperienceEntry {
	return {
		id: "test-entry",
		category: "work",
		type: "internship",
		company: "示例公司",
		companyEn: "Example Corp",
		companyLogo: "",
		role: "开发实习生",
		roleEn: "Dev Intern",
		department: "研发部",
		departmentEn: "Engineering",
		location: "重庆",
		locationEn: "Chongqing",
		startDate: "2025-01",
		endDate: "2025-06",
		summary: "中文摘要",
		summaryEn: "English summary",
		highlights: ["中文亮点"],
		highlightsEn: ["English highlight"],
		techStack: ["TypeScript"],
		relatedProjectIds: [],
		links: [
			{ label: "官网", labelEn: "Official Site", url: "https://example.com" },
		],
		...overrides,
	};
}

describe("experience constants", () => {
	test("expose supported categories and types", () => {
		expect(EXPERIENCE_CATEGORIES).toEqual([
			"work",
			"campus",
			"project",
			"github",
		]);
		expect(EXPERIENCE_TYPES).toEqual([
			"full-time",
			"internship",
			"part-time",
			"contract",
		]);
	});
});

describe("formatDateRange", () => {
	test("formats closed ranges", () => {
		expect(formatDateRange(makeEntry())).toBe("2025-01 — 2025-06");
	});

	test("formats open-ended ranges with custom present label", () => {
		expect(formatDateRange(makeEntry({ endDate: null }))).toBe(
			"2025-01 — 至今",
		);
		expect(formatDateRange(makeEntry({ endDate: null }), "Present")).toBe(
			"2025-01 — Present",
		);
	});
});

describe("localizeExperienceEntry", () => {
	test("returns the original entry for non-English locales", () => {
		const entry = makeEntry();
		expect(localizeExperienceEntry(entry, "zh-CN")).toBe(entry);
	});

	test("selects English fields for en locale", () => {
		const localized = localizeExperienceEntry(makeEntry(), "en");
		expect(localized.company).toBe("Example Corp");
		expect(localized.role).toBe("Dev Intern");
		expect(localized.department).toBe("Engineering");
		expect(localized.location).toBe("Chongqing");
		expect(localized.summary).toBe("English summary");
		expect(localized.highlights).toEqual(["English highlight"]);
		expect(localized.links).toEqual([
			{
				label: "Official Site",
				labelEn: "Official Site",
				url: "https://example.com",
			},
		]);
	});

	test("falls back to Chinese fields when English fields are missing", () => {
		const localized = localizeExperienceEntry(
			makeEntry({
				companyEn: undefined,
				roleEn: undefined,
				departmentEn: undefined,
				locationEn: undefined,
				summaryEn: undefined,
				highlightsEn: undefined,
				links: [{ label: "官网", url: "https://example.com" }],
			}),
			"en",
		);
		expect(localized.company).toBe("示例公司");
		expect(localized.role).toBe("开发实习生");
		expect(localized.department).toBe("研发部");
		expect(localized.location).toBe("重庆");
		expect(localized.summary).toBe("中文摘要");
		expect(localized.highlights).toEqual(["中文亮点"]);
		expect(localized.links).toEqual([
			{ label: "官网", url: "https://example.com" },
		]);
	});
});
