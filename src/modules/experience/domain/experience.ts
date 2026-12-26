export const EXPERIENCE_TYPES = [
	"full-time",
	"internship",
	"part-time",
	"contract",
] as const;

export type ExperienceType = (typeof EXPERIENCE_TYPES)[number];

export const EXPERIENCE_CATEGORIES = [
	"work",
	"campus",
	"project",
	"github",
] as const;

export type ExperienceCategory = (typeof EXPERIENCE_CATEGORIES)[number];

export interface ExperienceLink {
	label: string;
	labelEn?: string;
	url: string;
}

export interface ExperienceEntry {
	id: string;
	category: ExperienceCategory;
	/** 工作经历的类型（全职 / 实习 / 兼职 / 合同）；校园、项目、GitHub 可省略 */
	type?: ExperienceType;
	company: string;
	companyEn?: string;
	companyLogo: string;
	role: string;
	roleEn?: string;
	department: string;
	departmentEn?: string;
	/** 卡片背景图（如公司官网首屏视觉），用于简历经历卡片装饰 */
	backgroundImage?: string;
	/** 作品集项目封面图（来自 PostgreSQL Project.coverImage）；没有时沿用原卡片样式 */
	coverImage?: string;
	location: string;
	locationEn?: string;
	startDate: string;
	endDate: string | null;
	summary: string;
	summaryEn?: string;
	highlights: string[];
	highlightsEn?: string[];
	techStack: string[];
	relatedProjectIds: string[];
	links: ExperienceLink[];
}

export function formatDateRange(
	entry: ExperienceEntry,
	presentLabel = "至今",
): string {
	return entry.endDate
		? `${entry.startDate} — ${entry.endDate}`
		: `${entry.startDate} — ${presentLabel}`;
}

/** 根据 locale 选取经历条目的展示字段，缺失英文时回退中文 */
export function localizeExperienceEntry(
	entry: ExperienceEntry,
	locale: string,
): ExperienceEntry {
	if (locale !== "en") return entry;
	return {
		...entry,
		company: entry.companyEn ?? entry.company,
		role: entry.roleEn ?? entry.role,
		department: entry.departmentEn ?? entry.department,
		location: entry.locationEn ?? entry.location,
		summary: entry.summaryEn ?? entry.summary,
		highlights: entry.highlightsEn ?? entry.highlights,
		links: entry.links.map((link) => ({
			...link,
			label: link.labelEn ?? link.label,
		})),
	};
}

/** 后台编辑视图：在经历条目基础上附带可见性与排序等管理字段 */
export interface ExperienceAdminView extends ExperienceEntry {
	visible: boolean;
	sortOrder: number;
	createdAt: string;
	updatedAt: string;
}
