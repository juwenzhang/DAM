import { describe, expect, test } from "@rstest/core";
import { EXPERIENCE_SEED_ENTRIES } from "#/modules/experience/seed/experience.seed";
import { PROJECT_SEEDS } from "#/modules/projects/seed/projects.seed";
import { ABOUT_CONTENT_SEED } from "#/modules/site/seed/about.seed";
import { PROFILE } from "#/modules/site/seed/profile.seed";
import {
	aboutFromMatches,
	experiencesFromMatches,
	profileFromMatches,
	projectsFromMatches,
	siteContentFromMatches,
} from "#/modules/site/web/root-data";

describe("root-data match selectors", () => {
	test("fall back to static seeds when matches are missing", () => {
		const content = siteContentFromMatches(undefined);
		expect(content.profile).toBe(PROFILE);
		expect(content.projects).toBe(PROJECT_SEEDS);
		expect(content.experiences).toBe(EXPERIENCE_SEED_ENTRIES);
		expect(content.about).toBe(ABOUT_CONTENT_SEED);
		expect(siteContentFromMatches([])).toEqual(content);
		expect(siteContentFromMatches([{}])).toEqual(content);
	});

	test("use root loader data while filling missing fields from seeds", () => {
		const customProfile = { ...PROFILE, name: "Custom Name" };
		const matches = [
			{
				loaderData: {
					profile: customProfile,
					projects: [],
				},
			},
			{ loaderData: { profile: { ...PROFILE, name: "Ignored" } } },
		];

		const content = siteContentFromMatches(matches);
		expect(content.profile).toBe(customProfile);
		expect(content.projects).toEqual([]);
		expect(content.experiences).toBe(EXPERIENCE_SEED_ENTRIES);
		expect(content.about).toBe(ABOUT_CONTENT_SEED);
	});

	test("expose field-specific selectors", () => {
		const matches = [{ loaderData: { profile: { ...PROFILE, name: "X" } } }];
		expect(profileFromMatches(matches).name).toBe("X");
		expect(profileFromMatches(undefined)).toBe(PROFILE);
		expect(projectsFromMatches(undefined)).toBe(PROJECT_SEEDS);
		expect(aboutFromMatches(undefined)).toBe(ABOUT_CONTENT_SEED);
		expect(experiencesFromMatches(undefined)).toBe(EXPERIENCE_SEED_ENTRIES);
	});
});
