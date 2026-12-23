import type { Post } from "#/modules/blog/domain/post";

export interface ResolveSharedPostOptions {
	/** 是否扣减一次未登录访问次数；默认 true */
	consume?: boolean;
	/** 已打开过的访客即使在名额用完后也允许继续阅读 */
	bypassLimit?: boolean;
}

export interface CreateShareLinkOptions {
	/** 最多允许的未登录访客数，默认 10，范围 1-100 */
	maxUses?: number;
	/** 有效期天数，默认 7，范围 1-30 */
	expiresInDays?: number;
}

export interface CreateShareLinkResult {
	token: string;
	path: string;
	maxUses: number;
	remainingUses: number;
	expiresAt: string;
	sharerName: string | null;
}

export interface SharedPostInfo {
	sharerName: string | null;
	remainingUses: number;
	maxUses: number;
	expiresAt: string;
}

export type SharedPostResult =
	| { status: "ok"; post: Post; share: SharedPostInfo }
	| { status: "invalid" | "expired" | "exhausted" };

export type ShareTokenStatus = "active" | "expired" | "exhausted" | "revoked";

export interface ShareTokenAdminView {
	id: string;
	shortId: string;
	postSlug: string;
	postTitle: string;
	postStatus: string;
	postVisibility: "public" | "private";
	postAvailable: boolean;
	sharerName: string | null;
	createdBy: string | null;
	maxUses: number;
	usedCount: number;
	remainingUses: number;
	expiresAt: string;
	revokedAt: string | null;
	lastUsedAt: string | null;
	createdAt: string;
	status: ShareTokenStatus;
}

export interface RenewShareTokenOptions {
	/** 延长天数，1-365，默认 7 */
	expiresInDays?: number;
	/** 是否同时重置已用访客次数 */
	resetUsedCount?: boolean;
}
