/**
 * 站点个人信息：默认 seed / 静态 fallback 数据与类型定义。
 * 线上事实源为 PostgreSQL SiteProfile 表，可在站点管理 → 个人资料在线编辑；
 * DB 或 Redis 异常时回退到这里的 PROFILE。
 */
export interface TechLogo {
	name: string;
	slug: string;
}

export interface SiteProfileData {
	name: string;
	handle: string;
	school: string;
	schoolEn: string;
	birthday: string;
	/** 个人方向：不写固定坐标，程序员的坐标会变，方向更值得被看见 */
	focus: string;
	focusEn: string;
	github: string;
	twitter: string;
	qq: string;
	wechat: string;
	juejin: string;
	emails: string[];
	/** simple-icons slug（CC0 图标库），404 时组件自动回退文字徽标 */
	techLogos: TechLogo[];
	techStack: string[];
}

export const PROFILE: SiteProfileData = {
	name: "luhanxin",
	handle: "juwenzhang",
	school: "重庆邮电大学",
	schoolEn: "Chongqing Univ. of Posts & Telecom.",
	birthday: "2006-05-13",
	focus: "前端基建 / 全栈 / AI",
	focusEn: "Frontend Infrastructure / Full-stack / AI",
	github: "https://github.com/juwenzhang",
	twitter: "https://x.com/luhanxin5",
	qq: "3137536916",
	wechat: "juwenzhang_jzh",
	juejin: "https://juejin.cn/user/3877322821505440",
	emails: ["3137536916@qq.com", "juwenzhangjzh@gmail.com"],
	techLogos: [
		{ name: "Rust", slug: "rust" },
		{ name: "Python3", slug: "python" },
		{ name: "Nodejs", slug: "nodedotjs" },
		{ name: "React", slug: "react" },
		{ name: "Vue", slug: "vuedotjs" },
		{ name: "Tanstack", slug: "tanstack" },
		{ name: "Docker", slug: "docker" },
		{ name: "k8s", slug: "kubernetes" },
		{ name: "Flutter", slug: "flutter" },
		{ name: "Redis", slug: "redis" },
		{ name: "Postgresql", slug: "postgresql" },
		{ name: "Nextjs", slug: "nextdotjs" },
		// Taro 在 simple-icons 中无对应图标（会 404），仅保留在 techStack
		{ name: "Typescript", slug: "typescript" },
	],
	techStack: [
		"Rust",
		"Python3",
		"Nodejs",
		"React",
		"Vue3",
		"Tanstack",
		"Docker",
		"k8s",
		"Flutter",
		"Redis",
		"Postgresql",
		"Nextjs",
		"Garfish 微前端",
		"Taro",
		"Typescript",
	],
};
