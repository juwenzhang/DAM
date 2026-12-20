export interface Viewer {
	signedIn: boolean;
	isOwner: boolean;
	userId: string | null;
	name: string | null;
	email: string | null;
	imageUrl: string | null;
}
