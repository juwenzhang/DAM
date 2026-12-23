import type { ProjectSeed } from "#/modules/projects/contracts/project";
import type { SiteAboutContent } from "#/modules/site/domain/about";
import type { SiteProfileData } from "#/modules/site/domain/profile";

export type {
	AboutFaqItem,
	AboutLocalizedText,
	AboutSkillGroup,
	AboutSkillIcon,
	SiteAboutContent,
} from "#/modules/site/domain/about";
export type {
	SiteProfileData,
	TechLogo,
} from "#/modules/site/domain/profile";

export interface SiteBootstrapData {
	profile: SiteProfileData;
	projects: ProjectSeed[];
	about: SiteAboutContent;
}
