export interface Viewer {
	signedIn: boolean;
	isOwner: boolean;
	userId: string | null;
	/** GitHub login（如 juwenzhang），未登录为 null */
	login: string | null;
	name: string | null;
	email: string | null;
	imageUrl: string | null;
}
