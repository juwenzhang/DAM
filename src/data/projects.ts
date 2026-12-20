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
	/** 项目封面图（ImageKit CDN），点击封面跳转仓库 */
	coverImage?: string;
	status?: ProjectStatus;
	techStack: string[];
	techStackEn?: string[];
	star: ProjectStar;
	featured?: boolean;
}

const emptyStar = (): ProjectStar => ({
	situation: "",
	task: "",
	action: "",
	result: "",
});

export const PROJECT_SEEDS: ProjectSeed[] = [
	{
		owner: "juwenzhang",
		repo: "DAM",
		coverImage: "https://ik.imagekit.io/sy7f7ktnd/dam-projects/covers/dam.webp",
		title: "DAM · Personal Dev Hub",
		description:
			"个人数字枢纽：博客 / 作品集 / 工作与实习经历 / 数据看板，基于 TanStack Start 与 Headless DAM 构建",
		descriptionEn:
			"Personal dev hub: blog, projects, work and internship experience, and a stats dashboard, built with TanStack Start and Headless DAM.",
		status: "maintaining",
		techStack: [
			"TanStack Start",
			"React",
			"Vite",
			"TypeScript",
			"Tailwind CSS",
		],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "lhx-kit",
		coverImage:
			"https://ik.imagekit.io/sy7f7ktnd/dam-projects/covers/lhx-kit.webp",
		description: "TypeScript Monorepo 工程化工具集，沉淀开发体验与公共能力",
		descriptionEn:
			"TypeScript monorepo engineering toolkit for developer experience and shared utilities",
		techStack: ["TypeScript", "Monorepo", "DX"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "rag-workbench",
		coverImage:
			"https://ik.imagekit.io/sy7f7ktnd/dam-projects/covers/rag-workbench.webp",
		description: "RAG 工作台",
		descriptionEn: "RAG workbench",
		techStack: ["TypeScript", "RAG", "LLM"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "community_platform",
		techStack: ["TypeScript", "社区平台"],
		techStackEn: ["TypeScript", "Community platform"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "searchlight",
		coverImage:
			"https://ik.imagekit.io/sy7f7ktnd/dam-projects/covers/searchlight.webp",
		description: "基于 Rust + WASM 的全文检索实验",
		descriptionEn: "Full-text search experiment built with Rust and WASM",
		techStack: ["Rust", "WASM", "全文检索"],
		techStackEn: ["Rust", "WASM", "Full-text search"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "lyric-render",
		techStack: ["TypeScript", "歌词解析", "React/Vue"],
		techStackEn: ["TypeScript", "Lyrics parser", "React/Vue"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "error-monitor-sdk",
		techStack: ["TypeScript", "SDK", "监控"],
		techStackEn: ["TypeScript", "SDK", "Monitoring"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "react_music_ts",
		techStack: ["React", "TypeScript"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "blog_content_manager",
		techStack: ["Vue3", "TypeScript", "Element Plus"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "byte_react_airbnb",
		techStack: ["React", "Redux Toolkit", "Ant Design"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "juzhihong_hub",
		techStack: ["Koa", "Node.js", "JavaScript"],
		star: emptyStar(),
	},
	{
		owner: "lhx-space",
		repo: "infra-docs",
		techStack: ["TypeScript", "协同文档"],
		techStackEn: ["TypeScript", "Collaborative docs"],
		star: emptyStar(),
	},
	{
		owner: "lhx-space",
		repo: "infra-sso",
		coverImage:
			"https://ik.imagekit.io/sy7f7ktnd/dam-projects/covers/infra-sso.webp",
		description: "基于 Rust 的 SSO / OAuth2 单点登录服务",
		descriptionEn: "SSO and OAuth2 single sign-on service built with Rust",
		techStack: ["Rust", "SSO", "OAuth2"],
		star: emptyStar(),
	},
	{
		owner: "lhx-space",
		repo: "agent-engine",
		coverImage:
			"https://ik.imagekit.io/sy7f7ktnd/dam-projects/covers/agent-engine.webp",
		description: "TypeScript Agent 引擎，探索 AI 工作流与工具调用",
		descriptionEn:
			"TypeScript agent engine exploring AI workflows and tool calling",
		techStack: ["TypeScript", "Agent", "AI"],
		star: emptyStar(),
	},
	{
		owner: "lhx-space",
		repo: "lhx-spec-hub",
		description:
			"聚合多个仓库的 OpenSpec 规范内容，生成可跨仓库搜索的文档站（rspress / vitepress）",
		descriptionEn:
			"Aggregates OpenSpec specs across repositories into a cross-repo searchable docs site (rspress / vitepress)",
		techStack: ["TypeScript", "OpenSpec", "rspress", "vitepress"],
		star: emptyStar(),
	},
];
