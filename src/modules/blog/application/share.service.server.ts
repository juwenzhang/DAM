import { createHash, randomBytes } from "node:crypto";
import type { Viewer } from "#/features/auth/types";
import {
	PostStatus,
	PostVisibility,
	type Prisma,
} from "#/generated/prisma/client";
import type { Post } from "#/modules/blog/domain/post";
import { findPublishedPost } from "#/modules/blog/infrastructure/post.repository.server";
import { getPrisma } from "#/server/db/prisma.server";

export const SHARE_TOKEN_MAX_USES = 10;
export const SHARE_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const SHARE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;

function hashShareToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

/** 同一访客已打开过该分享链接的 cookie 名（用哈希避免暴露原始 token） */
export function shareSeenCookieName(rawToken: string): string {
	return `dam_share_${hashShareToken(rawToken.trim()).slice(0, 16)}`;
}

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

export async function createPostShareLink(
	slug: string,
	viewer: Viewer,
	options: CreateShareLinkOptions = {},
): Promise<CreateShareLinkResult> {
	if (!viewer.signedIn) {
		throw new Error("请先登录后再分享文章");
	}
	const prisma = getPrisma();
	const post = await prisma.post.findFirst({
		where: {
			slug,
			status: PostStatus.PUBLISHED,
			visibility: PostVisibility.PUBLIC,
		},
		select: { id: true },
	});
	if (!post) throw new Error("文章不存在或尚未发布");

	const now = new Date();
	try {
		await prisma.postShareToken.deleteMany({
			where: {
				postId: post.id,
				OR: [{ expiresAt: { lt: now } }, { revokedAt: { not: null } }],
			},
		});
	} catch {
		// 清理过期令牌失败不影响本次创建
	}

	const maxUsesRaw = options.maxUses ?? SHARE_TOKEN_MAX_USES;
	const maxUses =
		Number.isInteger(maxUsesRaw) && maxUsesRaw >= 1 && maxUsesRaw <= 100
			? maxUsesRaw
			: SHARE_TOKEN_MAX_USES;
	const expiresInDaysRaw = options.expiresInDays ?? 7;
	const expiresInDays =
		Number.isInteger(expiresInDaysRaw) &&
		expiresInDaysRaw >= 1 &&
		expiresInDaysRaw <= 30
			? expiresInDaysRaw
			: 7;

	const token = randomBytes(32).toString("base64url");
	const expiresAt = new Date(now.getTime() + expiresInDays * 86_400_000);
	await prisma.postShareToken.create({
		data: {
			tokenHash: hashShareToken(token),
			postId: post.id,
			createdBy: viewer.userId,
			sharerName: viewer.name,
			maxUses,
			expiresAt,
		},
	});

	return {
		token,
		path: `/share/${token}`,
		maxUses,
		remainingUses: maxUses,
		expiresAt: expiresAt.toISOString(),
		sharerName: viewer.name,
	};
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

/**
 * 校验并消费分享令牌：
 * - 仅已登录分享者可创建令牌；
 * - 未登录访客每次成功打开分享页消耗 1 次机会，最多 maxUses 次；
 * - 已登录访问者不消耗次数（本身已具备阅读权限）。
 */
export async function resolveSharedPost(
	rawToken: string,
	viewer: Viewer,
	options: ResolveSharedPostOptions = {},
): Promise<SharedPostResult> {
	const token = rawToken.trim();
	if (!SHARE_TOKEN_PATTERN.test(token)) return { status: "invalid" };

	const prisma = getPrisma();
	const record = await prisma.postShareToken.findUnique({
		where: { tokenHash: hashShareToken(token) },
		include: {
			post: { select: { slug: true, status: true, visibility: true } },
		},
	});
	if (!record || record.revokedAt) return { status: "invalid" };

	const now = new Date();
	if (record.expiresAt.getTime() <= now.getTime()) {
		return { status: "expired" };
	}
	if (
		record.post.status !== PostStatus.PUBLISHED ||
		record.post.visibility !== PostVisibility.PUBLIC
	) {
		return { status: "invalid" };
	}

	// 先确认文章可读，再决定是否扣减次数，避免读取失败也消耗名额
	const post = await findPublishedPost(record.post.slug);
	if (!post) return { status: "invalid" };

	const consume = options.consume ?? true;
	const bypassLimit = options.bypassLimit ?? false;
	let usedCount = record.usedCount;

	if (!viewer.signedIn) {
		if (consume) {
			const updated = await prisma.postShareToken.updateMany({
				where: {
					id: record.id,
					revokedAt: null,
					expiresAt: { gt: now },
					usedCount: { lt: record.maxUses },
				},
				data: {
					usedCount: { increment: 1 },
					lastUsedAt: now,
				},
			});
			if (updated.count === 0) {
				const latest = await prisma.postShareToken.findUnique({
					where: { id: record.id },
					select: { usedCount: true, expiresAt: true, revokedAt: true },
				});
				if (!latest || latest.revokedAt) return { status: "invalid" };
				if (latest.expiresAt.getTime() <= Date.now()) {
					return { status: "expired" };
				}
				return { status: "exhausted" };
			}
			const latest = await prisma.postShareToken.findUnique({
				where: { id: record.id },
				select: { usedCount: true },
			});
			if (latest) usedCount = latest.usedCount;
		} else {
			const latest = await prisma.postShareToken.findUnique({
				where: { id: record.id },
				select: {
					usedCount: true,
					maxUses: true,
					expiresAt: true,
					revokedAt: true,
				},
			});
			if (!latest || latest.revokedAt) return { status: "invalid" };
			if (latest.expiresAt.getTime() <= Date.now()) {
				return { status: "expired" };
			}
			if (!bypassLimit && latest.usedCount >= latest.maxUses) {
				return { status: "exhausted" };
			}
			usedCount = latest.usedCount;
		}
	}

	return {
		status: "ok",
		post,
		share: {
			sharerName: record.sharerName,
			remainingUses: Math.max(0, record.maxUses - usedCount),
			maxUses: record.maxUses,
			expiresAt: record.expiresAt.toISOString(),
		},
	};
}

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

const shareTokenPostInclude = {
	post: {
		select: {
			slug: true,
			title: true,
			status: true,
			visibility: true,
		},
	},
} satisfies Prisma.PostShareTokenInclude;

type ShareTokenAdminRow = Prisma.PostShareTokenGetPayload<{
	include: typeof shareTokenPostInclude;
}>;

function mapShareTokenAdminRow(
	row: ShareTokenAdminRow,
	now = Date.now(),
): ShareTokenAdminView {
	const status: ShareTokenStatus = row.revokedAt
		? "revoked"
		: row.expiresAt.getTime() <= now
			? "expired"
			: row.usedCount >= row.maxUses
				? "exhausted"
				: "active";
	const postAvailable =
		row.post.status === PostStatus.PUBLISHED &&
		row.post.visibility === PostVisibility.PUBLIC;
	return {
		id: row.id,
		shortId: row.id.slice(0, 8),
		postSlug: row.post.slug,
		postTitle: row.post.title,
		postStatus:
			row.post.status === PostStatus.PUBLISHED
				? "published"
				: row.post.status === PostStatus.PENDING_REVIEW
					? "pending_review"
					: "draft",
		postVisibility:
			row.post.visibility === PostVisibility.PRIVATE ? "private" : "public",
		postAvailable,
		sharerName: row.sharerName,
		createdBy: row.createdBy,
		maxUses: row.maxUses,
		usedCount: row.usedCount,
		remainingUses: Math.max(0, row.maxUses - row.usedCount),
		expiresAt: row.expiresAt.toISOString(),
		revokedAt: row.revokedAt?.toISOString() ?? null,
		lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
		createdAt: row.createdAt.toISOString(),
		status,
	};
}

/** 站长后台：最近 200 条分享令牌及状态 */
export async function listShareTokensForAdmin(
	limit = 200,
): Promise<ShareTokenAdminView[]> {
	const prisma = getPrisma();
	const now = Date.now();
	const rows = await prisma.postShareToken.findMany({
		orderBy: { createdAt: "desc" },
		take: Math.min(Math.max(limit, 1), 500),
		include: shareTokenPostInclude,
	});
	return rows.map((row) => mapShareTokenAdminRow(row, now));
}

export interface RenewShareTokenOptions {
	/** 延长天数，1-365，默认 7 */
	expiresInDays?: number;
	/** 是否同时重置已用访客次数 */
	resetUsedCount?: boolean;
}

/** 站长后台：分享令牌续期（从当前有效期或现在起延长；已撤销令牌不可续期） */
export async function renewShareTokenById(
	id: string,
	options: RenewShareTokenOptions = {},
): Promise<ShareTokenAdminView | null> {
	const prisma = getPrisma();
	const record = await prisma.postShareToken.findUnique({
		where: { id },
		include: shareTokenPostInclude,
	});
	if (!record) return null;
	if (record.revokedAt) {
		throw new Error("已撤销的分享令牌不能续期");
	}
	const daysRaw = options.expiresInDays ?? 7;
	if (!Number.isInteger(daysRaw) || daysRaw < 1 || daysRaw > 365) {
		throw new Error("续期天数需为 1-365 的整数");
	}
	const now = new Date();
	const baseTime = Math.max(record.expiresAt.getTime(), now.getTime());
	const expiresAt = new Date(baseTime + daysRaw * 86_400_000);
	const updated = await prisma.postShareToken.update({
		where: { id },
		data: {
			expiresAt,
			...(options.resetUsedCount ? { usedCount: 0 } : {}),
		},
		include: shareTokenPostInclude,
	});
	return mapShareTokenAdminRow(updated, now.getTime());
}

export async function revokeShareTokenById(id: string): Promise<boolean> {
	const prisma = getPrisma();
	const updated = await prisma.postShareToken.updateMany({
		where: { id, revokedAt: null },
		data: { revokedAt: new Date() },
	});
	return updated.count > 0;
}

export async function deleteShareTokenById(id: string): Promise<boolean> {
	const prisma = getPrisma();
	const deleted = await prisma.postShareToken.deleteMany({
		where: { id },
	});
	return deleted.count > 0;
}
