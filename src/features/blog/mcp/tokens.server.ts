import { createHash, randomBytes } from "node:crypto";
import { isOwnerIdentity } from "#/features/auth/auth.server";
import type { Viewer } from "#/features/auth/types";
import { ensureSiteUser } from "#/features/users/users.server";
import { McpRole, type User } from "#/generated/prisma/client";
import { getPrisma } from "#/server/db/prisma.server";
import {
	MCP_PERMISSIONS,
	type McpPermission,
	type McpRoleName,
	normalizePermissionList,
	resolveTokenPermissions,
	resolveUserPermissions,
} from "./permissions";
import type {
	McpTokenView,
	McpUserAdminView,
	McpViewerCapabilities,
} from "./types";

export const MCP_TOKEN_PREFIX = "dam_mcp_";
export const MCP_TOKEN_MAX_TTL_DAYS = 366;
export const MCP_TOKEN_EXPIRY_PRESETS = [30, 60, 90, 180, 365] as const;
export const MCP_TOKEN_MAX_PER_USER = 20;
export const MCP_IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;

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

/** 文章卡片 / 详情页展示 MCP 提示词时读取权限，不产生数据库写入 */
export async function getViewerMcpCapabilities(
	viewer: Viewer,
): Promise<McpViewerCapabilities> {
	if (!viewer.signedIn || !viewer.userId) {
		return {
			signedIn: false,
			isOwner: false,
			role: null,
			permissions: [],
			active: true,
		};
	}
	let permissionsRecord: unknown = [];
	let active = true;
	try {
		const prisma = getPrisma();
		const user = await prisma.mcpUser.findUnique({
			where: { githubId: viewer.userId },
			select: { permissions: true, active: true },
		});
		if (user) {
			permissionsRecord = user.permissions;
			active = user.active;
		}
	} catch {
		// 权限读取失败时按只读兜底，不影响文章阅读
	}
	const role: McpRoleName = viewer.isOwner ? "owner" : "standard";
	return {
		signedIn: true,
		isOwner: viewer.isOwner,
		role,
		permissions: resolveUserPermissions({
			role,
			permissions: permissionsRecord,
		}),
		active,
	};
}

/** 登录用户在数据库中的 MCP 权限档案（首次访问 / 申请令牌时自动建档） */
export async function ensureMcpUser(viewer: Viewer) {
	if (!viewer.signedIn || !viewer.userId) {
		throw new Error("请先登录后再管理 MCP 令牌");
	}
	const prisma = getPrisma();
	const siteUser = await ensureSiteUser(viewer).catch(() => null);
	const githubId = viewer.userId;
	const githubLogin = viewer.login || viewer.name || `user-${githubId}`;
	const name = viewer.name || githubLogin;
	const role = viewer.isOwner ? McpRole.OWNER : McpRole.STANDARD;

	return prisma.mcpUser.upsert({
		where: { githubId },
		create: {
			githubId,
			userId: siteUser?.id ?? null,
			githubLogin,
			name,
			email: viewer.email,
			role,
		},
		update: {
			userId: siteUser?.id ?? undefined,
			githubLogin,
			name,
			email: viewer.email,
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
	viewer: Viewer,
	input: CreateMcpTokenInput,
): Promise<CreateMcpTokenResult> {
	const user = await ensureMcpUser(viewer);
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
	viewer: Viewer,
	tokenId: string,
): Promise<boolean> {
	const user = await ensureMcpUser(viewer);
	const prisma = getPrisma();
	const updated = await prisma.mcpAccessToken.updateMany({
		where: { id: tokenId, userId: user.id, revokedAt: null },
		data: { revokedAt: new Date() },
	});
	return updated.count > 0;
}

export interface McpAuthContext {
	tokenId: string;
	tokenName: string;
	tokenPrefix: string;
	user: {
		id: string;
		siteUserId: string | null;
		githubId: string;
		githubLogin: string;
		name: string;
		email: string | null;
		role: McpRoleName;
	};
	permissions: McpPermission[];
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

export async function updateMcpUser(input: UpdateMcpUserInput) {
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
	const updated = await prisma.mcpUser.update({
		where: { id: input.id },
		data: {
			...(input.permissions !== undefined
				? { permissions: normalizePermissionList(input.permissions) }
				: {}),
			...(input.active !== undefined ? { active: input.active } : {}),
		},
	});
	return {
		id: updated.id,
		githubLogin: updated.githubLogin,
		role: roleName(updated.role),
		permissions: resolveUserPermissions({
			role: roleName(updated.role),
			permissions: updated.permissions,
		}),
		active: updated.active,
	};
}
