import { createHash, randomBytes } from "node:crypto";
import type { Viewer } from "#/features/auth/types";
import { PostStatus, PostVisibility } from "#/generated/prisma/client";
import { getPrisma } from "#/lib/prisma.server";
import type { Post } from "./index";
import { findPublishedPost } from "./repository";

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
