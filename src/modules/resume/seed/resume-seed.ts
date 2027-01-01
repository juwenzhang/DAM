import type { ResumeLocale } from "@dam/domain/resume/ats";
import type { ResumeData, ResumeEntry } from "@dam/domain/resume/resume";
import { EXPERIENCE_ENTRIES } from "#/modules/experience/seed/experience.seed";
import { PROJECT_SEEDS } from "#/modules/projects/seed/projects.seed";
import { PROFILE } from "#/modules/site/seed/profile.seed";

function formatDateRange(
	start: string,
	end: string | null | undefined,
	locale: ResumeLocale,
): string {
	const from = start.replaceAll("-", ".");
	if (!from) return "";
	const to = end
		? end.replaceAll("-", ".")
		: locale === "en"
			? "Present"
			: "至今";
	return `${from} — ${to}`;
}

/** 用站点已有的个人资料、实习经历与项目种子生成一份可继续编辑的简历 */
export function buildResumeFromSiteProfile(locale: ResumeLocale): ResumeData {
	const isEn = locale === "en";
	const experience: ResumeEntry[] = EXPERIENCE_ENTRIES.filter(
		(entry) => entry.category === "work" && entry.type !== "internship",
	).map((entry, index) => ({
		id: `site-exp-${index}`,
		title: (isEn ? entry.companyEn : entry.company) || entry.company,
		subtitle: (isEn ? entry.roleEn : entry.role) || entry.role,
		date: formatDateRange(entry.startDate, entry.endDate, locale),
		detail: (
			(isEn ? entry.highlightsEn : entry.highlights) ??
			entry.highlights ??
			[]
		)
			.filter(Boolean)
			.join("\n"),
	}));

	const internships: ResumeEntry[] = EXPERIENCE_ENTRIES.filter(
		(entry) => entry.type === "internship",
	).map((entry, index) => ({
		id: `site-intern-${index}`,
		title: (isEn ? entry.companyEn : entry.company) || entry.company,
		subtitle: (isEn ? entry.roleEn : entry.role) || entry.role,
		date: formatDateRange(entry.startDate, entry.endDate, locale),
		detail: (
			(isEn ? entry.highlightsEn : entry.highlights) ??
			entry.highlights ??
			[]
		)
			.filter(Boolean)
			.join("\n"),
	}));

	const projects: ResumeEntry[] = PROJECT_SEEDS.slice(0, 5).map(
		(seed, index) => ({
			id: `site-project-${index}`,
			title: seed.title ?? seed.repo,
			subtitle: seed.techStack.slice(0, 4).join(" · "),
			date: formatDateRange(seed.startDate ?? "", seed.endDate, locale),
			detail: (isEn ? seed.descriptionEn : seed.description) ?? "",
		}),
	);

	const education: ResumeEntry[] = [
		{
			id: "site-education-0",
			title: (isEn ? PROFILE.schoolEn : PROFILE.school) || PROFILE.school,
			subtitle: (isEn ? PROFILE.focusEn : PROFILE.focus) || PROFILE.focus,
			date: "",
			detail: "",
		},
	];

	return {
		name: PROFILE.name,
		title: isEn ? PROFILE.focusEn : PROFILE.focus,
		location: "",
		phone: "",
		email: PROFILE.emails[0] ?? "",
		website: PROFILE.github,
		summary: "",
		skills: PROFILE.techStack.join("、"),
		skillsDetail: PROFILE.techStack.join("、"),
		experience,
		internships,
		projects,
		education,
	};
}
