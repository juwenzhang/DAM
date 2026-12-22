import { PROFILE, type SiteProfileData } from "#/data/profile";
import { PROJECT_SEEDS, type ProjectSeed } from "#/data/projects";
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
