import type { ExperienceEntry } from "@dam/domain/experience/experience";
import type { SiteAboutContent } from "@dam/domain/site/about";
import type { SiteProfileData } from "@dam/domain/site/profile";
import type { ProjectSeed } from "../projects/project";

export type {
	AboutFaqItem,
	AboutLocalizedText,
	AboutSkillGroup,
	AboutSkillIcon,
	SiteAboutContent,
} from "@dam/domain/site/about";
export type {
	SiteProfileData,
	TechLogo,
} from "@dam/domain/site/profile";

export interface SiteBootstrapData {
	profile: SiteProfileData;
	projects: ProjectSeed[];
	experiences: ExperienceEntry[];
	about: SiteAboutContent;
}
