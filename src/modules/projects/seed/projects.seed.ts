import type {
	ProjectSeed,
	ProjectStar,
} from "#/modules/projects/domain/project";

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
		startDate: "2026-12",
		endDate: null,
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
		startDate: "2026-05",
		endDate: "2026-12",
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
		startDate: "2026-10",
		endDate: "2026-10",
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
		startDate: "2026-03",
		endDate: "2026-08",
		techStack: ["TypeScript", "社区平台"],
		techStackEn: ["TypeScript", "Community platform"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "searchlight",
		startDate: "2026-06",
		endDate: "2026-06",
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
		startDate: "2026-02",
		endDate: "2026-02",
		techStack: ["TypeScript", "歌词解析", "React/Vue"],
		techStackEn: ["TypeScript", "Lyrics parser", "React/Vue"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "error-monitor-sdk",
		startDate: "2025-12",
		endDate: "2025-12",
		techStack: ["TypeScript", "SDK", "监控"],
		techStackEn: ["TypeScript", "SDK", "Monitoring"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "react_music_ts",
		startDate: "2025-03",
		endDate: "2025-04",
		techStack: ["React", "TypeScript"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "blog_content_manager",
		startDate: "2025-02",
		endDate: "2025-03",
		techStack: ["Vue3", "TypeScript", "Element Plus"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "byte_react_airbnb",
		startDate: "2025-02",
		endDate: "2025-03",
		techStack: ["React", "Redux Toolkit", "Ant Design"],
		star: emptyStar(),
	},
	{
		owner: "juwenzhang",
		repo: "juzhihong_hub",
		startDate: "2025-03",
		endDate: "2025-03",
		techStack: ["Koa", "Node.js", "JavaScript"],
		star: emptyStar(),
	},
	{
		owner: "lhx-space",
		repo: "infra-docs",
		startDate: "2026-08",
		endDate: "2026-11",
		techStack: ["TypeScript", "协同文档"],
		techStackEn: ["TypeScript", "Collaborative docs"],
		star: emptyStar(),
	},
	{
		owner: "lhx-space",
		repo: "infra-sso",
		startDate: "2026-08",
		endDate: "2026-08",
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
		startDate: "2026-08",
		endDate: "2026-10",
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
		startDate: "2026-08",
		endDate: "2026-08",
		description:
			"聚合多个仓库的 OpenSpec 规范内容，生成可跨仓库搜索的文档站（rspress / vitepress）",
		descriptionEn:
			"Aggregates OpenSpec specs across repositories into a cross-repo searchable docs site (rspress / vitepress)",
		techStack: ["TypeScript", "OpenSpec", "rspress", "vitepress"],
		star: emptyStar(),
	},
];
