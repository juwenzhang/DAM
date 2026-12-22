import { createContext, type ReactNode, useContext } from "react";
import { ABOUT_CONTENT_SEED, type SiteAboutContent } from "#/data/about";
import { PROFILE, type SiteProfileData } from "#/data/profile";
import { PROJECT_SEEDS, type ProjectSeed } from "#/data/projects";

export interface SiteContentData {
	profile: SiteProfileData;
	projects: ProjectSeed[];
	about: SiteAboutContent;
}

const DEFAULT_SITE_CONTENT: SiteContentData = {
	profile: PROFILE,
	projects: PROJECT_SEEDS,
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

export function useSiteAbout(): SiteAboutContent {
	return useContext(SiteContentContext).about;
}
