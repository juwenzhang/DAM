import { createHash, randomBytes } from "node:crypto";
import {
	McpRole,
	NotificationType,
	type User,
} from "#/generated/prisma/client";
import { isOwnerIdentity } from "#/modules/auth/application/auth.service.server";
import {
	type Actor,
	assertSignedInActor,
} from "#/modules/auth/contracts/actor";
import {
	MCP_PERMISSIONS,
	type McpPermission,
	type McpRoleName,
	normalizePermissionList,
	resolveTokenPermissions,
	resolveUserPermissions,
} from "#/modules/mcp/contracts/permissions";
import type {
	McpAuthContext,
	McpTokenView,
	McpUserAdminView,
} from "#/modules/mcp/contracts/types";
import { createNotification } from "#/modules/notifications/application/notification.service.server";
import { getPrisma } from "#/server/db/prisma.server";

export type { McpAuthContext } from "#/modules/mcp/contracts/types";

export const MCP_TOKEN_PREFIX = "dam_mcp_";
export const MCP_TOKEN_MAX_TTL_DAYS = 366;
export const MCP_TOKEN_EXPIRY_PRESETS = [30, 60, 90, 180, 365] as const;
export const MCP_TOKEN_MAX_PER_USER = 20;

const MCP_TOKEN_PATTERN = /^dam_mcp_[A-Za-z0-9_-]{20,200}$/;

export function hashMcpToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

function roleName(role: McpRole): McpRoleName {
	return role === McpRole.OWNER ? "owner" : "standard";
}

interface McpUserRecordLike {
	id: string;
	githubId: string;
	githubLogin: string;
	name: string;
	email: string | null;
	role: McpRole;
	permissions: unknown;
	active: boolean;
}

function isOwnerRecord(user: McpUserRecordLike): boolean {
	if (user.role === McpRole.OWNER) return true;
	return isOwnerIdentity({
		usernames: [user.githubLogin],
		emails: user.email ? [user.email] : [],
	});
}

/** 登录用户在数据库中的 MCP 权限档案（首次访问 / 申请令牌时自动建档） */
export async function ensureMcpUser(actor: Actor) {
	assertSignedInActor(actor, "请先登录后再管理 MCP 令牌");
	const githubId = actor.identityId;
	if (!githubId) {
		throw new Error("无法读取当前用户的 GitHub 身份");
	}
	const prisma = getPrisma();
	const githubLogin = actor.login || actor.name || `user-${githubId}`;
	const name = actor.name || githubLogin;
	const role = actor.isOwner ? McpRole.OWNER : McpRole.STANDARD;

	return prisma.mcpUser.upsert({
		where: { githubId },
		create: {
			githubId,
			userId: actor.userId ?? null,
			githubLogin,
			name,
			email: actor.email ?? null,
			role,
		},
		update: {
			userId: actor.userId ?? undefined,
			githubLogin,
			name,
			email: actor.email ?? null,
			role,
		},
	});
}

/** 由统一 users 记录建立/获取 MCP 档案（权限审批等后台流程使用） */
export async function ensureMcpUserForUser(user: User) {
	const prisma = getPrisma();
	const role = user.role === "OWNER" ? McpRole.OWNER : McpRole.STANDARD;
	return prisma.mcpUser.upsert({
		where: { githubId: user.githubId },
		create: {
			githubId: user.githubId,
			userId: user.id,
			githubLogin: user.githubLogin,
			name: user.name,
			email: user.email,
			role,
		},
		update: {
			userId: user.id,
			githubLogin: user.githubLogin,
			name: user.name,
			email: user.email,
			role,
		},
	});
}

function toTokenView(
	token: {
		id: string;
		name: string;
		tokenPrefix: string;
		scopes: unknown;
		expiresAt: Date;
		revokedAt: Date | null;
		lastUsedAt: Date | null;
		createdAt: Date;
	},
	userPermissions: readonly McpPermission[],
	now: Date,
): McpTokenView {
	const scopes = normalizePermissionList(token.scopes);
	const status = token.revokedAt
		? "revoked"
		: token.expiresAt.getTime() <= now.getTime()
			? "expired"
			: "active";
	return {
		id: token.id,
		name: token.name,
		tokenPrefix: token.tokenPrefix,
		scopes,
		effectivePermissions: resolveTokenPermissions(userPermissions, scopes),
		expiresAt: token.expiresAt.toISOString(),
		revokedAt: token.revokedAt?.toISOString() ?? null,
		lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
		createdAt: token.createdAt.toISOString(),
		status,
	};
}

export async function listMcpTokens(user: McpUserRecordLike) {
	const prisma = getPrisma();
	const tokens = await prisma.mcpAccessToken.findMany({
		where: { userId: user.id },
		orderBy: { createdAt: "desc" },
	});
	const now = new Date();
	const userPermissions = resolveUserPermissions({
		role: isOwnerRecord(user) ? "owner" : roleName(user.role),
		permissions: user.permissions,
	});
	return tokens.map((token) => toTokenView(token, userPermissions, now));
}

export interface CreateMcpTokenInput {
	name: string;
	expiresInDays: number;
	scopes?: string[];
}

export interface CreateMcpTokenResult {
	/** 仅本次返回的明文令牌 */
	token: string;
	record: McpTokenView;
}

export async function createMcpToken(
	actor: Actor,
	input: CreateMcpTokenInput,
): Promise<CreateMcpTokenResult> {
	const user = await ensureMcpUser(actor);
	if (!user.active) {
		throw new Error("账号已被停用，无法申请 MCP 令牌");
	}

	const name = input.name.trim();
	if (!name || name.length > 64) {
		throw new Error("令牌名称长度需在 1-64 个字符之间");
	}

	const expiresInDays = input.expiresInDays;
	if (
		!Number.isInteger(expiresInDays) ||
		expiresInDays < 1 ||
		expiresInDays > MCP_TOKEN_MAX_TTL_DAYS
	) {
		throw new Error(`有效期需为 1-${MCP_TOKEN_MAX_TTL_DAYS} 天`);
	}

	const userRole: McpRoleName = isOwnerRecord(user)
		? "owner"
		: roleName(user.role);
	const userPermissions = resolveUserPermissions({
		role: userRole,
		permissions: user.permissions,
	});
	const unknownScopes = (input.scopes ?? []).filter(
		(scope) => !MCP_PERMISSIONS.includes(scope as McpPermission),
	);
	if (unknownScopes.length > 0) {
		throw new Error(`未知权限 scope：${unknownScopes.join(", ")}`);
	}
	const requestedScopes = normalizePermissionList(input.scopes);
	// 非站长不能通过令牌拿到账号没有的权限
	const allowed = new Set(userPermissions);
	for (const scope of requestedScopes) {
		if (!allowed.has(scope)) {
			throw new Error(`当前账号没有权限 ${scope}，无法申请该 scope`);
		}
	}

	const prisma = getPrisma();
	const activeCount = await prisma.mcpAccessToken.count({
		where: {
			userId: user.id,
			revokedAt: null,
			expiresAt: { gt: new Date() },
		},
	});
	if (activeCount >= MCP_TOKEN_MAX_PER_USER) {
		throw new Error(
			`有效令牌数量已达上限（${MCP_TOKEN_MAX_PER_USER}），请先撤销不再使用的令牌`,
		);
	}

	const token = `${MCP_TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
	const tokenPrefix = `${token.slice(0, MCP_TOKEN_PREFIX.length + 8)}…`;
	const now = new Date();
	const expiresAt = new Date(now.getTime() + expiresInDays * 86_400_000);

	const created = await prisma.mcpAccessToken.create({
		data: {
			userId: user.id,
			name,
			tokenPrefix,
			tokenHash: hashMcpToken(token),
			scopes: requestedScopes,
			expiresAt,
		},
	});

	return {
		token,
		record: toTokenView(created, userPermissions, now),
	};
}

export async function revokeMcpToken(
	actor: Actor,
	tokenId: string,
): Promise<boolean> {
	const user = await ensureMcpUser(actor);
	const prisma = getPrisma();
	const updated = await prisma.mcpAccessToken.updateMany({
		where: { id: tokenId, userId: user.id, revokedAt: null },
		data: { revokedAt: new Date() },
	});
	return updated.count > 0;
}

export type McpTokenResolveResult =
	| { ok: true; auth: McpAuthContext }
	| {
			ok: false;
			code: "invalid" | "expired" | "revoked" | "disabled";
			message: string;
	  };

/** 解析并校验 MCP Bearer Token，计算当前令牌的有效权限 */
export async function resolveMcpToken(
	rawToken: string,
): Promise<McpTokenResolveResult> {
	const token = rawToken.trim();
	if (!MCP_TOKEN_PATTERN.test(token)) {
		return { ok: false, code: "invalid", message: "无效的 MCP 访问令牌" };
	}
	const prisma = getPrisma();
	const record = await prisma.mcpAccessToken.findUnique({
		where: { tokenHash: hashMcpToken(token) },
		include: { user: true },
	});
	if (!record) {
		return { ok: false, code: "invalid", message: "无效的 MCP 访问令牌" };
	}
	if (record.revokedAt) {
		return { ok: false, code: "revoked", message: "MCP 访问令牌已撤销" };
	}
	const now = new Date();
	if (record.expiresAt.getTime() <= now.getTime()) {
		return { ok: false, code: "expired", message: "MCP 访问令牌已过期" };
	}
	if (!record.user.active) {
		return { ok: false, code: "disabled", message: "MCP 账号已被停用" };
	}

	const owner = isOwnerRecord(record.user);
	const role: McpRoleName = owner ? "owner" : roleName(record.user.role);
	if (owner && record.user.role !== McpRole.OWNER) {
		// 站长身份以站点配置为准，顺手纠正数据库中的角色
		await prisma.mcpUser
			.update({
				where: { id: record.user.id },
				data: { role: McpRole.OWNER },
			})
			.catch(() => {
				// 非关键更新失败忽略
			});
	}

	const userPermissions = resolveUserPermissions({
		role,
		permissions: record.user.permissions,
	});
	const permissions = resolveTokenPermissions(userPermissions, record.scopes);

	// 节流更新 lastUsedAt，避免每次请求都写库
	const lastUsed = record.lastUsedAt?.getTime() ?? 0;
	if (now.getTime() - lastUsed > 60_000) {
		await prisma.mcpAccessToken
			.update({
				where: { id: record.id },
				data: { lastUsedAt: now },
			})
			.catch(() => {
				// 非关键更新失败忽略
			});
	}

	return {
		ok: true,
		auth: {
			tokenId: record.id,
			tokenName: record.name,
			tokenPrefix: record.tokenPrefix,
			user: {
				id: record.user.id,
				siteUserId:
					record.user.userId ??
					(
						await prisma.user
							.findUnique({
								where: { githubId: record.user.githubId },
								select: { id: true },
							})
							.catch(() => null)
					)?.id ??
					null,
				githubId: record.user.githubId,
				githubLogin: record.user.githubLogin,
				name: record.user.name,
				email: record.user.email,
				role,
			},
			permissions,
		},
	};
}

export async function listMcpUsers(): Promise<McpUserAdminView[]> {
	const prisma = getPrisma();
	const users = await prisma.mcpUser.findMany({
		orderBy: [{ role: "asc" }, { createdAt: "asc" }],
		include: {
			tokens: { select: { revokedAt: true, expiresAt: true } },
		},
	});
	const now = Date.now();
	return users.map((user) => ({
		id: user.id,
		githubLogin: user.githubLogin,
		name: user.name,
		email: user.email,
		role: isOwnerRecord(user) ? "owner" : roleName(user.role),
		permissions: resolveUserPermissions({
			role: isOwnerRecord(user) ? "owner" : roleName(user.role),
			permissions: user.permissions,
		}),
		active: user.active,
		createdAt: user.createdAt.toISOString(),
		tokenCount: user.tokens.length,
		activeTokenCount: user.tokens.filter(
			(token) => !token.revokedAt && token.expiresAt.getTime() > now,
		).length,
	}));
}

export interface UpdateMcpUserInput {
	id: string;
	permissions?: string[];
	active?: boolean;
}

export async function updateMcpUser(
	input: UpdateMcpUserInput,
	options: { actorUserId?: string | null } = {},
) {
	const prisma = getPrisma();
	const target = await prisma.mcpUser.findUnique({ where: { id: input.id } });
	if (!target) throw new Error("MCP 用户不存在");
	if (isOwnerRecord(target)) {
		throw new Error("站长账号始终拥有全部权限，不能在用户权限表中修改");
	}
	if (input.permissions !== undefined) {
		const unknown = input.permissions.filter(
			(item) => !MCP_PERMISSIONS.includes(item as McpPermission),
		);
		if (unknown.length > 0) {
			throw new Error(`未知权限：${unknown.join(", ")}`);
		}
	}
	const beforePermissions = resolveUserPermissions({
		role: roleName(target.role),
		permissions: target.permissions,
	});
	const updated = await prisma.mcpUser.update({
		where: { id: input.id },
		data: {
			...(input.permissions !== undefined
				? { permissions: normalizePermissionList(input.permissions) }
				: {}),
			...(input.active !== undefined ? { active: input.active } : {}),
		},
	});
	const afterPermissions = resolveUserPermissions({
		role: roleName(updated.role),
		permissions: updated.permissions,
	});
	const added = afterPermissions.filter(
		(permission) => !beforePermissions.includes(permission),
	);
	const removed = beforePermissions.filter(
		(permission) => !afterPermissions.includes(permission),
	);
	const activeChanged = target.active !== updated.active;
	if (added.length > 0 || removed.length > 0 || activeChanged) {
		const recipient = await prisma.user.findUnique({
			where: { githubId: updated.githubId },
			select: { id: true },
		});
		if (recipient) {
			const lines: string[] = [];
			if (activeChanged) {
				lines.push(`MCP 访问状态：${updated.active ? "已启用" : "已停用"}`);
			}
			if (added.length > 0) lines.push(`新增权限：${added.join(", ")}`);
			if (removed.length > 0) lines.push(`移除权限：${removed.join(", ")}`);
			const onlyActiveChanged =
				activeChanged && added.length === 0 && removed.length === 0;
			await createNotification({
				recipientUserId: recipient.id,
				type: NotificationType.PERMISSION_UPDATED,
				title: onlyActiveChanged
					? `MCP 访问已${updated.active ? "启用" : "停用"}`
					: "你的 MCP 权限已更新",
				body: lines.join("\n"),
				link: "/account/mcp/permissions",
				actorUserId: options.actorUserId ?? null,
				metadata: {
					mcpUserId: updated.id,
					added,
					removed,
					active: updated.active,
				},
				dedupeKey: `mcp-permission-updated:${updated.id}:${updated.updatedAt.getTime()}`,
			}).catch((error) => {
				console.warn(
					"[mcp] 创建权限变更通知失败：",
					error instanceof Error ? error.message : error,
				);
			});
		}
	}
	return {
		id: updated.id,
		githubLogin: updated.githubLogin,
		role: roleName(updated.role),
		permissions: afterPermissions,
		active: updated.active,
	};
}
