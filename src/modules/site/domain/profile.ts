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
