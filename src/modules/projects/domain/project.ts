/**
 * 作品集仓库清单 + 手工策划内容（STAR / 技术栈 / 展示名）。
 * GitHub 元数据（描述、语言、stars、创建/活跃时间）由 Server Functions 动态拉取。
 * STAR 文案留空时不渲染；后续通过编辑页或手动填写补齐。
 */

export const PROJECT_STATUSES = [
	"building",
	"maintaining",
	"archived",
] as const;

export type ProjectStatus = (typeof PROJECT_STATUSES)[number];

export interface ProjectStar {
	situation: string; // S：背景
	task: string; // T：做了什么 / 目标
	action: string; // A：技术动作
	result: string; // R：结果
}

export interface ProjectSeed {
	owner: string;
	repo: string;
	/** 展示名，缺省用 repo */
	title?: string;
	/** GitHub description 为空时的兜底文案 */
	description?: string;
	descriptionEn?: string;
	/** 项目详情 Markdown（后台编辑，概览页渲染） */
	detailMarkdown?: string;
	detailMarkdownEn?: string;
	/** 项目封面图（ImageKit CDN），点击封面跳转仓库 */
	coverImage?: string;
	/** 项目经历时间节点（YYYY-MM）；endDate 为 null 表示至今 */
	startDate?: string;
	endDate?: string | null;
	status?: ProjectStatus;
	techStack: string[];
	techStackEn?: string[];
	star: ProjectStar;
	featured?: boolean;
}
