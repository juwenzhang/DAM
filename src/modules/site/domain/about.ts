/** 关于页可在线编辑的内容（中文 / 英文双语），PostgreSQL site_profile.about_content 为事实源。 */

export type AboutSkillIcon = "layers" | "server" | "wrench" | "sparkles";

export interface AboutLocalizedText {
	zh: string;
	en: string;
}

export interface AboutSkillGroup {
	key: string;
	icon: AboutSkillIcon;
	title: AboutLocalizedText;
	itemsZh: string[];
	itemsEn: string[];
}

export interface AboutFaqItem {
	question: AboutLocalizedText;
	answer: AboutLocalizedText;
}

export interface SiteAboutContent {
	sub: AboutLocalizedText;
	role: AboutLocalizedText;
	summary2: AboutLocalizedText;
	summary3: AboutLocalizedText;
	contactNote: AboutLocalizedText;
	reposValue: string;
	interests: AboutLocalizedText[];
	skillGroups: AboutSkillGroup[];
	featuredProjects: string[];
	faq: AboutFaqItem[];
}
