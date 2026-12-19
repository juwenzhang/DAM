/**
 * 个人信息。随时可直接补充修改，关于页与首页会读取这里。
 */
export const PROFILE = {
	name: "luhanxin",
	handle: "juwenzhang",
	school: "重庆邮电大学",
	schoolEn: "Chongqing Univ. of Posts & Telecom.",
	birthday: "2006-05-13",
	/** 个人方向：不写固定坐标，程序员的坐标会变，方向更值得被看见 */
	focus: "前端基建 / 全栈 / AI",
	focusEn: "Frontend Infrastructure / Full-stack / AI",
	github: "https://github.com/juwenzhang",
	twitter: "https://x.com/luhanxin5",
	qq: "3137536916",
	wechat: "juwenzhang_jzh",
	juejin: "https://juejin.cn/user/3877322821505440",
	emails: ["3137536916@qq.com", "juwenzhangjzh@gmail.com"],
	/** simple-icons slug（CC0 图标库），404 时组件自动回退文字徽标 */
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
} as const;
