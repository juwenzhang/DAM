/**
 * 经历数据（字段约定见 CLAUDE.md §5）。
 *
 * companyLogo 留空时渲染首字徽标；后续接入 ImageKit 后填 CDN 地址即可。
 * endDate 为 null 表示「至今」。
 * category 用于经历页分组：work 在左栏，campus / project / github 在右栏。
 */

import { imagekitUrl } from "#/features/media/imagekit-paths";
import type { ProjectSeed } from "#/modules/projects/domain/project";
import { PROJECT_SEEDS } from "#/modules/projects/seed/projects.seed";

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

const WORK_ENTRIES: ExperienceEntry[] = [
	{
		id: "intern-2026-tencent",
		category: "work",
		type: "internship",
		company: "腾讯",
		companyEn: "Tencent",
		companyLogo: imagekitUrl("dam-experience-logos/tencent.svg"),
		backgroundImage: imagekitUrl("dam-decor/experience-bgs/tencent.webp"),
		role: "全栈开发实习生",
		roleEn: "Full-stack Development Intern",
		department: "",
		departmentEn: "",
		location: "",
		locationEn: "",
		startDate: "2026-02",
		endDate: "2026-09",
		summary:
			"参与腾讯全栈与 AI 相关业务开发，使用 Vue 与 Node.js 交付前后端功能，并参与 MCP 工具接入与 AI 工作流探索。",
		summaryEn:
			"Worked on full-stack and AI-related projects at Tencent, shipping frontend and backend features with Vue and Node.js while integrating MCP tools and exploring AI workflows.",
		highlights: [
			"基于 Vue + Node.js 参与业务全栈开发，负责前端页面、接口联调与基础服务端能力交付",
			"参与 MCP（Model Context Protocol）相关工具接入与封装，将内部能力注册为可供 AI 调用的工具",
			"结合 AI 工作流探索研发提效场景，参与工具调用链路调试与问题排查",
		],
		highlightsEn: [
			"Contributed to full-stack development with Vue and Node.js, delivering frontend pages, API integration, and core backend capabilities",
			"Integrated and wrapped MCP (Model Context Protocol) tools, exposing internal capabilities as callable tools for AI",
			"Explored AI workflows for engineering productivity, helping debug tool-calling chains and troubleshoot issues",
		],
		techStack: ["Vue", "Node.js", "MCP", "AI"],
		relatedProjectIds: [],
		links: [
			{
				label: "官网",
				labelEn: "Official Site",
				url: "https://www.tencent.com/",
			},
		],
	},
	{
		id: "intern-2025-baidu-netdisk",
		category: "work",
		type: "internship",
		company: "百度网盘",
		companyEn: "Baidu Netdisk",
		companyLogo: imagekitUrl("dam-experience-logos/baidu.svg"),
		backgroundImage: imagekitUrl("dam-decor/experience-bgs/baidu.webp"),
		role: "全栈开发实习生",
		roleEn: "Full-stack Development Intern",
		department: "",
		departmentEn: "",
		location: "",
		locationEn: "",
		startDate: "2025-07",
		endDate: "2025-12",
		summary:
			"参与百度网盘全栈开发，核心参与 CDN 离线包架构搭建、BFF 接口开发与内部基建建设。",
		summaryEn:
			"Worked on full-stack development for Baidu Netdisk, focusing on the CDN offline package architecture, BFF API development, and internal infrastructure.",
		highlights: [
			"参与 CDN 离线包架构搭建，负责资源组织、按需加载与离线访问链路的开发与联调",
			"参与 BFF 接口开发与数据聚合，使用 TypeScript 维护前后端类型约定与接口联调",
			"参与前端内部基建与工程化建设，使用 pnpm 维护公共依赖、脚本与构建流程",
		],
		highlightsEn: [
			"Contributed to the CDN offline package architecture, building resource organization, on-demand loading, and offline access flows",
			"Developed BFF APIs and data aggregation, maintaining frontend-backend type contracts with TypeScript",
			"Contributed to internal frontend infrastructure and tooling, managing shared dependencies, scripts, and build flows with pnpm",
		],
		techStack: ["Vue", "TypeScript", "CDN", "BFF", "pnpm", "Node.js"],
		relatedProjectIds: [],
		links: [
			{
				label: "官网",
				labelEn: "Official Site",
				url: "https://pan.baidu.com/",
			},
		],
	},
	{
		id: "intern-2025-bytedance",
		category: "work",
		type: "internship",
		company: "字节跳动",
		companyEn: "ByteDance",
		companyLogo: imagekitUrl("dam-experience-logos/bytedance.svg"),
		backgroundImage: imagekitUrl("dam-decor/experience-bgs/bytedance.webp"),
		role: "全栈开发实习生",
		roleEn: "Full-stack Development Intern",
		department: "",
		departmentEn: "",
		location: "",
		locationEn: "",
		startDate: "2025-01",
		endDate: "2025-05",
		summary:
			"参与字节跳动业务全栈开发，基于 React、TypeScript 与 Node.js 交付前端页面、服务端接口与内部工具。",
		summaryEn:
			"Worked on full-stack development at ByteDance, shipping frontend pages, server-side APIs, and internal tools with React, TypeScript, and Node.js.",
		highlights: [
			"基于 React + TypeScript 参与业务页面与通用组件开发，完成交互逻辑、联调与上线交付",
			"使用 Node.js 参与服务端接口与内部工具开发，协助打通前后端数据链路",
			"参与需求评审、测试与上线流程，配合团队完成问题定位与迭代优化",
		],
		highlightsEn: [
			"Built business pages and shared components with React and TypeScript, covering interaction logic, API integration, and releases",
			"Developed server-side APIs and internal tools with Node.js, helping connect frontend and backend data flows",
			"Participated in requirement reviews, testing, and releases, collaborating on issue diagnosis and iteration",
		],
		techStack: ["React", "TypeScript", "Node.js"],
		relatedProjectIds: [],
		links: [
			{
				label: "官网",
				labelEn: "Official Site",
				url: "https://www.bytedance.com/",
			},
		],
	},
];

const CAMPUS_ENTRIES: ExperienceEntry[] = [
	{
		id: "campus-cqupt-hongyan-2024",
		category: "campus",
		company: "重庆邮电大学",
		companyEn: "Chongqing University of Posts and Telecommunications",
		companyLogo: "",
		role: "技术成员",
		roleEn: "Tech Member",
		department: "红岩网校工作站",
		departmentEn: "Hongyan Online School Workstation",
		location: "重庆",
		locationEn: "Chongqing",
		startDate: "2024-08",
		endDate: null,
		summary:
			"加入重庆邮电大学红岩网校工作站，参与技术学习、项目实践与团队协作，持续打磨前端 / 全栈开发能力。",
		summaryEn:
			"Member of the Hongyan Online School Workstation at CQUPT, taking part in technical learning, project practice, and teamwork while building frontend and full-stack skills.",
		highlights: [
			"参与工作站日常技术学习、项目实践与团队协作",
			"结合课程与开源项目持续输出前端 / 全栈实践与学习分享",
		],
		highlightsEn: [
			"Participated in regular technical learning, project practice, and teamwork at the workstation",
			"Connected coursework and open-source projects to keep building frontend and full-stack practice and sharing what I learn",
		],
		techStack: ["TypeScript", "React", "Vue", "Node.js"],
		relatedProjectIds: [],
		links: [],
	},
];

const GITHUB_ENTRIES: ExperienceEntry[] = [
	{
		id: "github-juwenzhang-2023",
		category: "github",
		company: "GitHub",
		companyEn: "GitHub",
		companyLogo: "",
		role: "开源开发者",
		roleEn: "Open-source Developer",
		department: "juwenzhang",
		departmentEn: "juwenzhang",
		location: "远程",
		locationEn: "Remote",
		startDate: "2023-09",
		endDate: null,
		summary:
			"持续维护个人 GitHub 开源仓库，覆盖前端工程、全栈应用、Rust 与 AI 工具等方向，保持活跃提交与项目迭代。",
		summaryEn:
			"Continuously maintaining personal open-source repositories on GitHub across frontend engineering, full-stack apps, Rust, and AI tooling, with steady commits and project iteration.",
		highlights: [
			"累计 130+ 公开仓库，覆盖前端、全栈、Rust 与 AI 等方向",
			"持续维护个人与组织开源项目，沉淀工程实践与文档",
		],
		highlightsEn: [
			"130+ public repositories spanning frontend, full-stack, Rust, and AI",
			"Continuously maintaining personal and organization open-source projects with engineering notes and docs",
		],
		techStack: ["TypeScript", "Rust", "React", "Vue", "Node.js"],
		relatedProjectIds: [],
		links: [{ label: "GitHub", url: "https://github.com/juwenzhang" }],
	},
];

/** 作品集仓库时间节点：取自各仓库 GitHub created_at / pushed_at（DAM 为本地开发起始） */
const PROJECT_TIMELINES: Record<
	string,
	{ startDate: string; endDate: string | null }
> = {
	"juwenzhang/DAM": { startDate: "2026-12", endDate: null },
	"juwenzhang/lhx-kit": { startDate: "2026-05", endDate: "2026-12" },
	"juwenzhang/rag-workbench": { startDate: "2026-10", endDate: "2026-10" },
	"juwenzhang/community_platform": {
		startDate: "2026-03",
		endDate: "2026-08",
	},
	"juwenzhang/searchlight": { startDate: "2026-06", endDate: "2026-06" },
	"juwenzhang/lyric-render": { startDate: "2026-02", endDate: "2026-02" },
	"juwenzhang/error-monitor-sdk": {
		startDate: "2025-12",
		endDate: "2025-12",
	},
	"juwenzhang/react_music_ts": { startDate: "2025-03", endDate: "2025-04" },
	"juwenzhang/blog_content_manager": {
		startDate: "2025-02",
		endDate: "2025-03",
	},
	"juwenzhang/byte_react_airbnb": {
		startDate: "2025-02",
		endDate: "2025-03",
	},
	"juwenzhang/juzhihong_hub": { startDate: "2025-03", endDate: "2025-03" },
	"lhx-space/infra-docs": { startDate: "2026-08", endDate: "2026-11" },
	"lhx-space/infra-sso": { startDate: "2026-08", endDate: "2026-08" },
	"lhx-space/agent-engine": { startDate: "2026-08", endDate: "2026-10" },
	"lhx-space/lhx-spec-hub": { startDate: "2026-08", endDate: "2026-08" },
};

function buildProjectEntries(projects: ProjectSeed[]): ExperienceEntry[] {
	return projects
		.map<ExperienceEntry>((seed) => {
			const key = `${seed.owner}/${seed.repo}`;
			const timeline = PROJECT_TIMELINES[key] ?? {
				startDate: "",
				endDate: null,
			};
			const title = seed.title ?? seed.repo;
			const summary = seed.description ?? `${title} 开源项目`;
			return {
				id: `project-${seed.owner}-${seed.repo}-${timeline.startDate}`.toLowerCase(),
				category: "project",
				company: key,
				companyEn: key,
				companyLogo: "",
				coverImage: seed.coverImage,
				role: title,
				roleEn: title,
				department: "",
				departmentEn: "",
				location: "",
				locationEn: "",
				startDate: timeline.startDate,
				endDate: timeline.endDate,
				summary,
				summaryEn: seed.descriptionEn ?? summary,
				highlights: [],
				highlightsEn: [],
				techStack: seed.techStack,
				relatedProjectIds: [key],
				links: [{ label: "GitHub", url: `https://github.com/${key}` }],
			};
		})
		.sort((a, b) => b.startDate.localeCompare(a.startDate));
}

/** 组合静态经历（工作/校园/GitHub）与动态作品集项目，按时间倒序 */
export function buildExperienceEntries(
	projects: ProjectSeed[] = PROJECT_SEEDS,
): ExperienceEntry[] {
	return [
		...WORK_ENTRIES,
		...CAMPUS_ENTRIES,
		...GITHUB_ENTRIES,
		...buildProjectEntries(projects),
	].sort((a, b) => {
		const startCmp = b.startDate.localeCompare(a.startDate);
		if (startCmp !== 0) return startCmp;
		const aEnd = a.endDate ?? "9999-12";
		const bEnd = b.endDate ?? "9999-12";
		return bEnd.localeCompare(aEnd);
	});
}

/** 静态 seed fallback（兼容旧引用；页面应优先使用 buildExperienceEntries + DB 项目） */
export const EXPERIENCE_ENTRIES: ExperienceEntry[] =
	buildExperienceEntries(PROJECT_SEEDS);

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
