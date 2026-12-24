export interface Viewer {
	signedIn: boolean;
	/** 可进入站长后台（站点角色 owner） */
	isOwner: boolean;
	/** 站点主所有者（luhanxin 本人），可编辑个人资料 / 关于页 / 作品集 */
	isPrimaryOwner: boolean;
	userId: string | null;
	/** GitHub login（如 juwenzhang），未登录为 null */
	login: string | null;
	name: string | null;
	email: string | null;
	imageUrl: string | null;
}
