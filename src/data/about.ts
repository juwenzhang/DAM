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

export const ABOUT_CONTENT_SEED: SiteAboutContent = {
	sub: {
		zh: "CQUPT // RESUME & PROFILE // FRONTEND · FULL-STACK · AI",
		en: "CQUPT // RESUME & PROFILE // FRONTEND · FULL-STACK · AI",
	},
	role: {
		zh: "全栈开发者 / 开源维护者",
		en: "Full-stack developer / Open-source maintainer",
	},
	summary2: {
		zh: "从 2023 年开始在 GitHub 持续输出开源项目，先后在字节跳动、百度网盘、腾讯担任全栈开发实习生，参与 React / Vue、Node.js、BFF、CDN 离线包与 MCP 工具接入等实际业务交付。习惯把复杂问题拆解为可复用的工程方案，并用文章沉淀实践。",
		en: "Active on GitHub since 2023, with full-stack internships at ByteDance, Baidu Netdisk, and Tencent — shipping work across React / Vue, Node.js, BFF, CDN offline packages, and MCP tool integration. I enjoy turning complex problems into reusable engineering patterns and writing down what I learn.",
	},
	summary3: {
		zh: "我偏爱把重复的事情沉淀成基础设施：长期维护 Monorepo 工程、开发前端插件与工具链，享受从零搭建研发体验和调试链路的过程。也在持续探索 MCP、AI Agent 与自动化工作流，让工程实践更高效、更可靠。",
		en: "I love turning repetitive work into infrastructure: maintaining monorepos, building frontend plugins and developer tooling, and crafting developer experiences and debugging workflows from scratch. I also keep exploring MCP, AI agents and automated workflows to make engineering practice faster and more reliable.",
	},
	contactNote: {
		zh: "欢迎交流前端基建、全栈与 AI 工程实践，也欢迎实习或合作机会。",
		en: "Feel free to reach out about frontend infrastructure, full-stack and AI engineering — or internship and collaboration opportunities.",
	},
	reposValue: "130+",
	interests: [
		{ zh: "Monorepo 工程", en: "Monorepo engineering" },
		{ zh: "前端插件开发", en: "Frontend plugins" },
		{ zh: "工具链研发", en: "Toolchain R&D" },
		{ zh: "研发体验 DX", en: "Developer experience" },
		{ zh: "MCP 与 Agent", en: "MCP & Agents" },
		{ zh: "AI 工程化", en: "AI engineering" },
	],
	skillGroups: [
		{
			key: "frontend",
			icon: "layers",
			title: { zh: "前端与跨端", en: "Frontend & cross-platform" },
			itemsZh: [
				"React",
				"Vue3",
				"TanStack Start",
				"Next.js",
				"TypeScript",
				"Taro",
				"Garfish",
				"Flutter",
			],
			itemsEn: [
				"React",
				"Vue3",
				"TanStack Start",
				"Next.js",
				"TypeScript",
				"Taro",
				"Garfish",
				"Flutter",
			],
		},
		{
			key: "backend",
			icon: "server",
			title: { zh: "后端与数据", en: "Backend & data" },
			itemsZh: ["Node.js", "Rust", "Python3", "PostgreSQL", "Redis", "BFF"],
			itemsEn: ["Node.js", "Rust", "Python3", "PostgreSQL", "Redis", "BFF"],
		},
		{
			key: "infra",
			icon: "wrench",
			title: { zh: "基建与工程化", en: "Infrastructure & tooling" },
			itemsZh: ["Docker", "k8s", "pnpm", "CDN 离线包", "微前端", "Monorepo"],
			itemsEn: [
				"Docker",
				"k8s",
				"pnpm",
				"CDN Offline Package",
				"Micro-frontend",
				"Monorepo",
			],
		},
		{
			key: "ai",
			icon: "sparkles",
			title: { zh: "AI 与协议", en: "AI & protocols" },
			itemsZh: ["MCP", "AI 工作流", "Agent", "RAG", "LLM"],
			itemsEn: ["MCP", "AI Workflow", "Agent", "RAG", "LLM"],
		},
	],
	featuredProjects: [
		"juwenzhang/DAM",
		"juwenzhang/lhx-kit",
		"lhx-space/agent-engine",
		"juwenzhang/rag-workbench",
		"juwenzhang/searchlight",
		"lhx-space/infra-sso",
	],
	faq: [],
};
