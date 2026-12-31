import { imagekitUrl } from "../media/imagekit-paths";

/** 年度总结状态与可见性 */
export type AnnualReportStatus = "draft" | "published";
export type AnnualVisibility = "public" | "private";

/** 板块类型：核心板块 + 可选板块 + 自定义 */
export type AnnualSectionKind =
	| "overview"
	| "summary"
	| "doings"
	| "feelings"
	| "plans"
	| "timeline"
	| "metrics"
	| "reflection"
	| "photos"
	| "closing"
	| "custom";

export interface AnnualSectionPreset {
	key: AnnualSectionKind;
	title: string;
	titleEn: string;
	description: string;
	descriptionEn: string;
	core: boolean;
}

export const ANNUAL_SECTION_PRESETS: AnnualSectionPreset[] = [
	{
		key: "overview",
		title: "年度概览",
		titleEn: "Overview",
		description: "年度关键词与整体印象，可由报告主字段直接驱动。",
		descriptionEn:
			"Keywords and overall impression driven by the report header.",
		core: true,
	},
	{
		key: "summary",
		title: "年度总结",
		titleEn: "Year in summary",
		description: "对自己这一年的整体叙述：成长、变化与总体评价。",
		descriptionEn: "A narrative of growth, change and overall reflections.",
		core: true,
	},
	{
		key: "doings",
		title: "今年做了哪些事情",
		titleEn: "What I did this year",
		description:
			"按主题分类的高光清单：工作职业、项目技术、学习成长、生活兴趣。",
		descriptionEn:
			"Highlights grouped by theme: work, projects, learning and life.",
		core: true,
	},
	{
		key: "feelings",
		title: "个人感情总结",
		titleEn: "Feelings and relationships",
		description: "感情与关系、心态变化、生活感悟（可设为私密板块）。",
		descriptionEn:
			"Relationships, mindset shifts and personal reflections (can be private).",
		core: true,
	},
	{
		key: "plans",
		title: "未来规划安排",
		titleEn: "Plans ahead",
		description: "明年的目标与计划，可分方向列条并附带状态。",
		descriptionEn: "Goals and plans for next year by direction and status.",
		core: true,
	},
	{
		key: "timeline",
		title: "年度时间线",
		titleEn: "Yearly timeline",
		description: "按月份记录关键事件，支撑侧边栏月份切换与锚点定位。",
		descriptionEn: "Monthly key events powering the sidebar month switcher.",
		core: true,
	},
	{
		key: "metrics",
		title: "年度数据一览",
		titleEn: "Year in numbers",
		description: "年度数字指标，如文章数、提交数、项目数、旅行城市数。",
		descriptionEn:
			"Numbers of the year: posts, commits, projects, cities, etc.",
		core: false,
	},
	{
		key: "reflection",
		title: "反思与遗憾",
		titleEn: "Reflections and regrets",
		description: "失意、教训与没做好的事情。",
		descriptionEn: "Setbacks, lessons and things left undone.",
		core: false,
	},
	{
		key: "photos",
		title: "年度影像",
		titleEn: "Moments in pictures",
		description: "精选年度照片与影像记录。",
		descriptionEn: "Selected photos and visual moments of the year.",
		core: false,
	},
	{
		key: "closing",
		title: "致谢 / 最后的话",
		titleEn: "Closing words",
		description: "简短收尾与致谢，可选。",
		descriptionEn: "A short closing note, optional.",
		core: false,
	},
	{
		key: "custom",
		title: "自定义板块",
		titleEn: "Custom section",
		description: "未归入预设的补充内容。",
		descriptionEn: "Additional content not covered by presets.",
		core: false,
	},
];

export function getAnnualSectionPreset(
	kind: string,
): AnnualSectionPreset | undefined {
	return ANNUAL_SECTION_PRESETS.find((item) => item.key === kind);
}

/** 结构化条目：可用于高光清单、规划、时间线事件、数据指标、影像 */
export interface AnnualItem {
	title: string;
	description?: string;
	/** 时间线或事件日期，YYYY-MM-DD（可选） */
	date?: string;
	/** 时间线月份 1-12（可选） */
	month?: number;
	link?: string;
	image?: string;
	tags?: string[];
}

export interface AnnualSectionView {
	id?: string;
	key: string;
	kind: AnnualSectionKind;
	title: string;
	titleEn: string;
	body: string;
	bodyEn: string;
	html: string;
	htmlEn: string;
	items: AnnualItem[];
	visibility: AnnualVisibility;
	order: number;
}

export interface AnnualReportView {
	id: string;
	year: number;
	slug: string;
	title: string;
	titleEn: string;
	summary: string;
	summaryEn: string;
	keywords: string[];
	coverImagePath: string | null;
	coverImageUrl: string;
	status: AnnualReportStatus;
	visibility: AnnualVisibility;
	publishedAt: string | null;
	createdAt: string;
	updatedAt: string;
	sections: AnnualSectionView[];
}

export function isValidAnnualYear(year: number): boolean {
	return Number.isInteger(year) && year >= 2000 && year <= 2100;
}

export function annualReportSlug(year: number): string {
	return `annual-${year}`;
}

export function annualReportPath(year: number): string {
	return `/blog/annual?year=${year}`;
}

export function annualCoverImageUrl(path: string | null | undefined): string {
	return path ? imagekitUrl(path) : "";
}

export function normalizeAnnualYear(value: unknown): number | null {
	const year =
		typeof value === "number"
			? value
			: typeof value === "string" && value.trim() !== ""
				? Number(value.trim())
				: Number.NaN;
	return isValidAnnualYear(year) ? Math.trunc(year) : null;
}
