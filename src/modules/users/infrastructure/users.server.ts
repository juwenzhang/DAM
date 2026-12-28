import type { Viewer } from "@dam/contracts/auth/viewer";
import { imagekitUrl } from "@dam/domain/media/imagekit-paths";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { SiteRole, type User } from "@dam/server-kit/generated/prisma/client";
import {
	getOwnerEmails,
	getOwnerGithubUsernames,
	isOwnerIdentity,
} from "#/modules/auth/application/auth.service.server";

const SITE_AVATAR_URL = imagekitUrl("dam-site/avatar.webp");

function resolveAvatarUrl(
	avatarUrl: string | null | undefined,
	role: SiteRole,
): string | null {
	if (avatarUrl) return avatarUrl;
	return role === SiteRole.OWNER ? SITE_AVATAR_URL : null;
}

function normalizeLogin(value: string | null | undefined): string {
	return (value || "").trim().toLowerCase();
}

/** 登录用户落地到统一 users 表（OAuth 回调、文章归属、协作者、通知都会引用） */
export async function ensureSiteUser(viewer: Viewer): Promise<User | null> {
	if (!viewer.signedIn || !viewer.userId) return null;
	const prisma = getPrisma();
	const githubLogin = viewer.login || viewer.name || `user-${viewer.userId}`;
	const name = viewer.name || githubLogin;
	const existing = await prisma.user.findUnique({
		where: { githubId: viewer.userId },
		select: { id: true, role: true, githubLogin: true },
	});
	const existingRole = existing?.role ?? null;
	const role =
		existingRole === SiteRole.OWNER || viewer.isOwner
			? SiteRole.OWNER
			: SiteRole.USER;

	if (existing) {
		// GitHub 登录名可能被其他历史账号占用：保留原登录名，避免唯一索引冲突导致登录用户无法关联站点账号
		let nextLogin = githubLogin;
		if (githubLogin !== existing.githubLogin) {
			const loginOwner = await prisma.user.findUnique({
				where: { githubLogin },
				select: { id: true },
			});
			if (loginOwner && loginOwner.id !== existing.id) {
				nextLogin = existing.githubLogin;
			}
		}
		return prisma.user.update({
			where: { id: existing.id },
			data: {
				githubLogin: nextLogin,
				name,
				email: viewer.email,
				avatarUrl: resolveAvatarUrl(viewer.imageUrl, role),
				role,
			},
		});
	}

	// 同一 GitHub 登录名可能对应历史用户：复用该行并补齐 githubId
	const loginOwner = await prisma.user.findUnique({
		where: { githubLogin },
		select: { id: true, role: true },
	});
	if (loginOwner) {
		const loginOwnerRole =
			loginOwner.role === SiteRole.OWNER || viewer.isOwner
				? SiteRole.OWNER
				: SiteRole.USER;
		return prisma.user.update({
			where: { id: loginOwner.id },
			data: {
				githubId: viewer.userId,
				name,
				email: viewer.email,
				avatarUrl: resolveAvatarUrl(viewer.imageUrl, loginOwnerRole),
				role: loginOwnerRole,
			},
		});
	}

	return prisma.user.create({
		data: {
			githubId: viewer.userId,
			githubLogin,
			name,
			email: viewer.email,
			avatarUrl: resolveAvatarUrl(viewer.imageUrl, role),
			role,
		},
	});
}

export async function findSiteUser(viewer: Viewer): Promise<{
	id: string;
	role: SiteRole;
} | null> {
	if (!viewer.signedIn || !viewer.userId) return null;
	try {
		const prisma = getPrisma();
		return prisma.user.findUnique({
			where: { githubId: viewer.userId },
			select: { id: true, role: true },
		});
	} catch {
		return null;
	}
}

export async function findSiteUserId(viewer: Viewer): Promise<string | null> {
	return (await findSiteUser(viewer))?.id ?? null;
}

export async function upsertSiteUserFromSession(session: {
	id: string;
	login: string;
	name: string;
	email: string | null;
	avatarUrl: string | null;
}): Promise<{ user: User; created: boolean }> {
	const prisma = getPrisma();
	const existing = await prisma.user.findUnique({
		where: { githubId: session.id },
		select: { role: true },
	});
	const role =
		existing?.role === SiteRole.OWNER ||
		isOwnerIdentity({
			emails: session.email ? [session.email] : [],
			usernames: [session.login],
		})
			? SiteRole.OWNER
			: SiteRole.USER;
	const user = await prisma.user.upsert({
		where: { githubId: session.id },
		create: {
			githubId: session.id,
			githubLogin: session.login,
			name: session.name || session.login,
			email: session.email,
			avatarUrl: resolveAvatarUrl(session.avatarUrl, role),
			role,
		},
		update: {
			githubLogin: session.login,
			name: session.name || session.login,
			email: session.email,
			avatarUrl: resolveAvatarUrl(session.avatarUrl, role),
			role,
		},
	});
	return { user, created: existing === null };
}

/** 站长用户（通知接收人、历史文章默认作者）；不存在时幂等创建 */
export async function getPrimaryOwnerUser(): Promise<User> {
	const prisma = getPrisma();
	const ownerLogins = new Set(getOwnerGithubUsernames().map(normalizeLogin));
	const ownerEmails = new Set(getOwnerEmails().map(normalizeLogin));
	const existing = await prisma.user.findFirst({
		where: {
			OR: [
				{ role: SiteRole.OWNER },
				{ githubLogin: { in: [...ownerLogins] } },
				{ email: { in: [...ownerEmails] } },
			],
		},
		orderBy: { createdAt: "asc" },
	});
	if (existing) return existing;

	const login = [...ownerLogins][0] || "juwenzhang";
	const email = [...ownerEmails][0] || null;
	return prisma.user.upsert({
		where: { githubId: `owner-${login}` },
		create: {
			githubId: `owner-${login}`,
			githubLogin: login,
			name: "luhanxin",
			email,
			role: SiteRole.OWNER,
		},
		update: { role: SiteRole.OWNER },
	});
}

export async function getUsersByLogins(logins: string[]): Promise<User[]> {
	const normalized = Array.from(
		new Set(logins.map((item) => item.trim().toLowerCase()).filter(Boolean)),
	);
	if (normalized.length === 0) return [];
	const prisma = getPrisma();
	return prisma.user.findMany({
		where: { githubLogin: { in: normalized } },
	});
}
