import {
	type Actor,
	ActorForbiddenError,
	assertOwnerActor,
} from "@dam/contracts/auth/actor";
import { resolveUserPermissions } from "@dam/contracts/mcp/permissions";
import type {
	SiteUserAdminView,
	SiteUserRole,
	UpdateSiteUserRoleInput,
} from "@dam/contracts/users/user";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	McpRole,
	NotificationType,
	SiteRole,
} from "@dam/server-kit/generated/prisma/client";
import { isOwnerIdentity } from "#/modules/auth/application/auth.service.server";
import { createNotification } from "#/modules/notifications/application/notification.service.server";

function roleFromPrisma(role: SiteRole): SiteUserRole {
	return role === SiteRole.OWNER ? "owner" : "user";
}

function roleToPrisma(role: SiteUserRole): SiteRole {
	return role === "owner" ? SiteRole.OWNER : SiteRole.USER;
}

function mapUser(row: {
	id: string;
	githubId: string;
	githubLogin: string;
	name: string;
	email: string | null;
	avatarUrl: string | null;
	role: SiteRole;
	createdAt: Date;
	updatedAt: Date;
	_count: {
		authoredPosts: number;
		collaborators: number;
	};
	mcpProfile: {
		id: string;
		role: McpRole;
		active: boolean;
		permissions: unknown;
	} | null;
}): SiteUserAdminView {
	const mcpRole = row.mcpProfile?.role === McpRole.OWNER ? "owner" : "standard";
	return {
		id: row.id,
		githubId: row.githubId,
		githubLogin: row.githubLogin,
		name: row.name,
		email: row.email,
		avatarUrl: row.avatarUrl,
		role: roleFromPrisma(row.role),
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
		authoredPostCount: row._count.authoredPosts,
		collaboratorPostCount: row._count.collaborators,
		mcpProfile: row.mcpProfile
			? {
					id: row.mcpProfile.id,
					role: mcpRole,
					active: row.mcpProfile.active,
					permissions: resolveUserPermissions({
						role: mcpRole,
						permissions: row.mcpProfile.permissions,
					}),
				}
			: null,
	};
}

const userInclude = {
	_count: {
		select: {
			authoredPosts: true,
			collaborators: true,
		},
	},
	mcpProfile: {
		select: {
			id: true,
			role: true,
			active: true,
			permissions: true,
		},
	},
} as const;

/** 站点用户列表（仅站长）：用户信息、文章 / 协作数量、MCP 档案摘要 */
export async function listSiteUsersForActor(
	actor: Actor,
): Promise<SiteUserAdminView[]> {
	assertOwnerActor(actor, "仅站点所有者可管理用户");
	const prisma = getPrisma();
	const rows = await prisma.user.findMany({
		orderBy: [{ role: "asc" }, { createdAt: "asc" }],
		include: userInclude,
	});
	return rows.map(mapUser);
}

/** 修改站点用户角色（owner / user）；同步 MCP 档案角色并保护最后一个站长 */
export async function updateSiteUserRoleForActor(
	actor: Actor,
	input: UpdateSiteUserRoleInput,
): Promise<SiteUserAdminView> {
	assertOwnerActor(actor, "仅站点所有者可管理用户");
	const prisma = getPrisma();
	const target = await prisma.user.findUnique({ where: { id: input.id } });
	if (!target) throw new Error("用户不存在");

	const nextRole = roleToPrisma(input.role);
	if (target.role === nextRole) {
		const unchanged = await prisma.user.findUniqueOrThrow({
			where: { id: target.id },
			include: userInclude,
		});
		return mapUser(unchanged);
	}
	if (target.id === actor.userId) {
		throw new ActorForbiddenError("不能修改自己的站点角色");
	}
	if (target.role === SiteRole.OWNER && nextRole === SiteRole.USER) {
		if (
			isOwnerIdentity({
				usernames: [target.githubLogin],
				emails: target.email ? [target.email] : [],
			})
		) {
			throw new ActorForbiddenError(
				"环境变量配置的站长无法在后台降级，请调整 OWNER_GITHUB_USERNAMES / OWNER_EMAILS",
			);
		}
		const ownerCount = await prisma.user.count({
			where: { role: SiteRole.OWNER },
		});
		if (ownerCount <= 1) {
			throw new ActorForbiddenError("至少需要保留一个站长账号");
		}
	}

	const updated = await prisma.$transaction(async (tx) => {
		await tx.user.update({
			where: { id: target.id },
			data: { role: nextRole },
		});
		await tx.mcpUser.updateMany({
			where: { githubId: target.githubId },
			data: {
				role: nextRole === SiteRole.OWNER ? McpRole.OWNER : McpRole.STANDARD,
			},
		});
		return tx.user.findUniqueOrThrow({
			where: { id: target.id },
			include: userInclude,
		});
	});
	const previousRole = roleFromPrisma(target.role);
	const nextRoleName = roleFromPrisma(nextRole);
	if (previousRole !== nextRoleName) {
		const roleLabel = (role: SiteUserRole) =>
			role === "owner" ? "站长（owner）" : "普通用户（user）";
		await createNotification({
			recipientUserId: target.id,
			type: NotificationType.USER_ROLE_CHANGED,
			title: `站点角色已变更：${roleLabel(nextRoleName)}`,
			body: `你的站点角色已由 ${roleLabel(previousRole)} 调整为 ${roleLabel(nextRoleName)}，MCP 账号角色已同步更新。`,
			link: "/",
			actorUserId: actor.userId ?? null,
			metadata: { previousRole, role: nextRoleName },
			dedupeKey: `user-role-changed:${target.id}:${nextRoleName}:${updated.updatedAt.getTime()}`,
		}).catch((error) => {
			console.warn(
				"[users] 创建角色变更通知失败：",
				error instanceof Error ? error.message : error,
			);
		});
	}
	return mapUser(updated);
}
