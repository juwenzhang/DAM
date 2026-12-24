/** Yjs 协作文档命名与令牌载荷契约（浏览器与服务端共用，不包含密钥） */
export const COLLAB_TOKEN_TTL_SECONDS = 10 * 60;

export interface CollabTokenPayload {
	slug: string;
	userId: string;
	login: string;
	isOwner: boolean;
	/** Unix 秒级过期时间 */
	exp: number;
}

export function collabDocumentName(slug: string): string {
	return `post:${slug}`;
}

export function parseCollabDocumentName(documentName: string): string | null {
	if (!documentName.startsWith("post:")) return null;
	const slug = documentName.slice("post:".length);
	return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) ? slug : null;
}

export interface CollabActiveSession {
	enabled: true;
	url: string;
	token: string;
	documentName: string;
	/** 初始 Yjs 快照（base64），用于首屏/离线立即渲染，连接后自动与服务端合并 */
	stateBase64: string;
	user: {
		id: string;
		name: string;
	};
}
