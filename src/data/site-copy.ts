import { PROFILE } from "./profile";

/**
 * 站点文案配置。
 * 首页 Hero 与 Footer 的展示文案统一收口在这里，组件只负责结构与样式。
 */
export const SITE_COPY = {
	hero: {
		kicker: "Life & Code",
		status: "慢慢生长",
		title: `你好，我是 ${PROFILE.name}`,
		description: `白天写代码，也认真生活。${PROFILE.focus}方向的开发者，也会在晴天出门散步。这里收着读过的书、走过的路、写过的小事，还有日子慢慢流过的痕迹。`,
		primaryCta: "去博客坐坐",
		secondaryCta: "看看 GitHub",
		figures: {
			door: { caption: "推门见晴", label: "FIG.01" },
			steps: { caption: "阶上花开", label: "FIG.02" },
		},
		avatar: {
			handle: PROFILE.handle,
			note: "慢慢走，慢慢写",
		},
	},
	footer: {
		tagline: "写代码，也养猫、看花、晒太阳。",
		copyrightNote: "慢慢写，也慢慢生活",
		curiosity: "保持好奇",
		weather: "晴时有风",
	},
} as const;
