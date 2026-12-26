import type { ExperienceEntry } from "#/modules/experience/domain/experience";
import { EXPERIENCE_SEED_ENTRIES } from "#/modules/experience/seed/experience.seed";
import type { ProjectSeed } from "#/modules/projects/domain/project";
import { PROJECT_SEEDS } from "#/modules/projects/seed/projects.seed";
import type { SiteAboutContent } from "#/modules/site/domain/about";
import type { SiteProfileData } from "#/modules/site/domain/profile";
import { ABOUT_CONTENT_SEED } from "#/modules/site/seed/about.seed";
import { PROFILE } from "#/modules/site/seed/profile.seed";
import type { SiteBootstrapData } from "./functions";

/** 从路由 head({ matches }) 中取 root loader 注入的个人信息 / 作品集 */
export function siteContentFromMatches(
	matches: ReadonlyArray<{ loaderData?: unknown }> | undefined,
): SiteBootstrapData {
	const rootData = matches?.[0]?.loaderData as
		| Partial<SiteBootstrapData>
		| undefined;
	return {
		profile: rootData?.profile ?? PROFILE,
		projects: rootData?.projects ?? PROJECT_SEEDS,
		experiences: rootData?.experiences ?? EXPERIENCE_SEED_ENTRIES,
		about: rootData?.about ?? ABOUT_CONTENT_SEED,
	};
}

export function profileFromMatches(
	matches: ReadonlyArray<{ loaderData?: unknown }> | undefined,
): SiteProfileData {
	return siteContentFromMatches(matches).profile;
}

export function projectsFromMatches(
	matches: ReadonlyArray<{ loaderData?: unknown }> | undefined,
): ProjectSeed[] {
	return siteContentFromMatches(matches).projects;
}

export function aboutFromMatches(
	matches: ReadonlyArray<{ loaderData?: unknown }> | undefined,
): SiteAboutContent {
	return siteContentFromMatches(matches).about;
}

export function experiencesFromMatches(
	matches: ReadonlyArray<{ loaderData?: unknown }> | undefined,
): ExperienceEntry[] {
	return siteContentFromMatches(matches).experiences;
}
