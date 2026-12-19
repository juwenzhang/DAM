/**
 * 工作与实习经历数据（字段约定见 CLAUDE.md §5）。
 *
 * 注意：当前为示例数据，请替换为真实经历。
 * companyLogo 留空时渲染公司首字母徽标；后续接入 ImageKit 后填 CDN 地址即可。
 * endDate 为 null 表示「至今」。
 */

export const EXPERIENCE_TYPES = [
	"full-time",
	"internship",
	"part-time",
	"contract",
] as const;

export type ExperienceType = (typeof EXPERIENCE_TYPES)[number];

export interface ExperienceLink {
	label: string;
	url: string;
}

export interface ExperienceEntry {
	id: string;
	type: ExperienceType;
	company: string;
	companyEn?: string;
	companyLogo: string;
	role: string;
	roleEn?: string;
	department: string;
	departmentEn?: string;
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

export const EXPERIENCE_ENTRIES: ExperienceEntry[] = [
	{
		id: "intern-001",
		type: "internship",
		company: "云栖智能",
		companyEn: "Yunqi Intelligence",
		companyLogo: "",
		role: "前端开发实习生",
		roleEn: "Frontend Development Intern",
		department: "基础平台部",
		departmentEn: "Platform Infrastructure",
		location: "杭州",
		locationEn: "Hangzhou",
		startDate: "2025-06",
		endDate: "2025-09",
		summary:
			"参与内部组件库与监控看板开发，负责图表模块与主题系统，沉淀组件文档。",
		summaryEn:
			"Worked on the internal component library and monitoring dashboard, owning chart modules and the theme system, and documented components.",
		highlights: [
			"独立交付监控看板暗色主题，覆盖 12 个业务页面",
			"沉淀组件文档与使用示例 20+ 篇",
		],
		highlightsEn: [
			"Delivered the monitoring dashboard's dark theme independently, covering 12 business pages",
			"Wrote 20+ component docs and usage examples",
		],
		techStack: ["React", "TypeScript", "AntV"],
		relatedProjectIds: ["proj-002"],
		links: [],
	},
	{
		id: "intern-002",
		type: "internship",
		company: "雾芯网络",
		companyEn: "Wuxin Network",
		companyLogo: "",
		role: "全栈开发实习生",
		roleEn: "Full-stack Development Intern",
		department: "效率工具组",
		departmentEn: "Productivity Tools",
		location: "北京",
		locationEn: "Beijing",
		startDate: "2026-01",
		endDate: null,
		summary:
			"负责内部工具的全栈开发，服务端与前端独立交付，统一第三方 API 接入方式。",
		summaryEn:
			"Owned full-stack development of internal tools, shipping both backend and frontend independently and unifying third-party API integration.",
		highlights: [
			"搭建 Server Functions 代理层，统一缓存、限流与错误降级",
			"将内部发布流程从 30 分钟压缩到 5 分钟",
		],
		highlightsEn: [
			"Built a Server Functions proxy layer with unified caching, rate limiting, and graceful fallbacks",
			"Cut the internal release process from 30 minutes to 5 minutes",
		],
		techStack: ["TanStack Start", "Server Functions", "Tailwind"],
		relatedProjectIds: ["proj-001"],
		links: [],
	},
	{
		id: "full-001",
		type: "full-time",
		company: "深空互动",
		companyEn: "Deep Space Interactive",
		companyLogo: "",
		role: "前端工程师",
		roleEn: "Frontend Engineer",
		department: "增长技术组",
		departmentEn: "Growth Engineering",
		location: "北京",
		locationEn: "Beijing",
		startDate: "2024-07",
		endDate: "2024-12",
		summary: "负责活动页与营销搭建平台的前端开发，关注性能与可维护性。",
		summaryEn:
			"Built frontend for campaign pages and the marketing page builder, with a focus on performance and maintainability.",
		highlights: [
			"活动页首屏耗时下降 40%",
			"搭建低代码营销模板 8 套，复用率 70%",
		],
		highlightsEn: [
			"Reduced campaign page first-screen load time by 40%",
			"Built 8 low-code marketing templates with a 70% reuse rate",
		],
		techStack: ["React", "Vite", "Biome"],
		relatedProjectIds: [],
		links: [],
	},
	{
		id: "part-001",
		type: "part-time",
		company: "开源社区",
		companyEn: "Open-source Community",
		companyLogo: "",
		role: "开源贡献者",
		roleEn: "Open-source Contributor",
		department: "",
		location: "远程",
		locationEn: "Remote",
		startDate: "2023-09",
		endDate: null,
		summary: "维护个人开源项目，参与社区 issue 与 PR，持续输出工具类库。",
		summaryEn:
			"Maintain personal open-source projects, contribute to community issues and PRs, and keep shipping utility libraries.",
		highlights: ["累计 130+ 公开仓库"],
		highlightsEn: ["130+ public repositories in total"],
		techStack: ["TypeScript"],
		relatedProjectIds: ["proj-002"],
		links: [{ label: "GitHub", url: "https://github.com/juwenzhang" }],
	},
];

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
	};
}
