import type { ExperienceEntry } from "@dam/domain/experience/experience";
import type { ProjectSeed } from "@dam/domain/projects/project";
import type { SiteAboutContent } from "@dam/domain/site/about";
import type { SiteProfileData } from "@dam/domain/site/profile";
import { createContext, type ReactNode, useContext } from "react";
import { EXPERIENCE_SEED_ENTRIES } from "#/modules/experience/seed/experience.seed";
import { PROJECT_SEEDS } from "#/modules/projects/seed/projects.seed";
import { ABOUT_CONTENT_SEED } from "#/modules/site/seed/about.seed";
import { PROFILE } from "#/modules/site/seed/profile.seed";

export interface SiteContentData {
	profile: SiteProfileData;
	projects: ProjectSeed[];
	experiences: ExperienceEntry[];
	about: SiteAboutContent;
}

const DEFAULT_SITE_CONTENT: SiteContentData = {
	profile: PROFILE,
	projects: PROJECT_SEEDS,
	experiences: EXPERIENCE_SEED_ENTRIES,
	about: ABOUT_CONTENT_SEED,
};

const SiteContentContext = createContext<SiteContentData>(DEFAULT_SITE_CONTENT);

export function SiteContentProvider({
	value,
	children,
}: {
	value: SiteContentData;
	children: ReactNode;
}) {
	return (
		<SiteContentContext.Provider value={value}>
			{children}
		</SiteContentContext.Provider>
	);
}

export function useSiteContent(): SiteContentData {
	return useContext(SiteContentContext);
}

export function useSiteProfile(): SiteProfileData {
	return useContext(SiteContentContext).profile;
}

export function useSiteProjects(): ProjectSeed[] {
	return useContext(SiteContentContext).projects;
}

export function useSiteExperiences(): ExperienceEntry[] {
	return useContext(SiteContentContext).experiences;
}

export function useSiteAbout(): SiteAboutContent {
	return useContext(SiteContentContext).about;
}
