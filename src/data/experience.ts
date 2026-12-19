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
	companyLogo: string;
	role: string;
	department: string;
	location: string;
	startDate: string;
	endDate: string | null;
	summary: string;
	highlights: string[];
	techStack: string[];
	relatedProjectIds: string[];
	links: ExperienceLink[];
}

export const EXPERIENCE_TYPE_LABEL: Record<ExperienceType, string> = {
	"full-time": "全职",
	internship: "实习",
	"part-time": "兼职",
	contract: "合同",
};

export const EXPERIENCE_ENTRIES: ExperienceEntry[] = [
	{
		id: "intern-001",
		type: "internship",
		company: "云栖智能",
		companyLogo: "",
		role: "前端开发实习生",
		department: "基础平台部",
		location: "杭州",
		startDate: "2025-06",
		endDate: "2025-09",
		summary:
			"参与内部组件库与监控看板开发，负责图表模块与主题系统，沉淀组件文档。",
		highlights: [
			"独立交付监控看板暗色主题，覆盖 12 个业务页面",
			"沉淀组件文档与使用示例 20+ 篇",
		],
		techStack: ["React", "TypeScript", "AntV"],
		relatedProjectIds: ["proj-002"],
		links: [],
	},
	{
		id: "intern-002",
		type: "internship",
		company: "雾芯网络",
		companyLogo: "",
		role: "全栈开发实习生",
		department: "效率工具组",
		location: "北京",
		startDate: "2026-01",
		endDate: null,
		summary:
			"负责内部工具的全栈开发，服务端与前端独立交付，统一第三方 API 接入方式。",
		highlights: [
			"搭建 Server Functions 代理层，统一缓存、限流与错误降级",
			"将内部发布流程从 30 分钟压缩到 5 分钟",
		],
		techStack: ["TanStack Start", "Server Functions", "Tailwind"],
		relatedProjectIds: ["proj-001"],
		links: [],
	},
	{
		id: "full-001",
		type: "full-time",
		company: "深空互动",
		companyLogo: "",
		role: "前端工程师",
		department: "增长技术组",
		location: "北京",
		startDate: "2024-07",
		endDate: "2024-12",
		summary: "负责活动页与营销搭建平台的前端开发，关注性能与可维护性。",
		highlights: [
			"活动页首屏耗时下降 40%",
			"搭建低代码营销模板 8 套，复用率 70%",
		],
		techStack: ["React", "Vite", "Biome"],
		relatedProjectIds: [],
		links: [],
	},
	{
		id: "part-001",
		type: "part-time",
		company: "开源社区",
		companyLogo: "",
		role: "开源贡献者",
		department: "",
		location: "远程",
		startDate: "2023-09",
		endDate: null,
		summary: "维护个人开源项目，参与社区 issue 与 PR，持续输出工具类库。",
		highlights: ["累计 130+ 公开仓库"],
		techStack: ["TypeScript"],
		relatedProjectIds: ["proj-002"],
		links: [{ label: "GitHub", url: "https://github.com/juwenzhang" }],
	},
];

export function formatDateRange(entry: ExperienceEntry): string {
	return entry.endDate
		? `${entry.startDate} — ${entry.endDate}`
		: `${entry.startDate} — 至今`;
}
