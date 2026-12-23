import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { McpRoleName } from "#/modules/mcp/contracts/permissions";
import type {
	McpAccessOverview,
	McpUserAdminView,
	McpViewerCapabilities,
} from "#/modules/mcp/contracts/types";

const createTokenSchema = z.object({
	name: z
		.string()
		.trim()
		.min(1, "请填写令牌名称")
		.max(64, "令牌名称最长 64 个字符"),
	expiresInDays: z
		.number()
		.int()
		.min(1, "有效期至少 1 天")
		.max(366, "有效期最长 366 天"),
	scopes: z.array(z.string()).optional(),
});

const tokenIdSchema = z.object({
	id: z.string().trim().min(1).max(64),
});

const updateMcpUserSchema = z.object({
	id: z.string().trim().min(1).max(64),
	permissions: z.array(z.string()).optional(),
	active: z.boolean().optional(),
});

export const getMcpAccessOverviewFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<McpAccessOverview | { signedIn: false }> => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) return { signedIn: false };

		const { ensureMcpUser, listMcpTokens } = await import(
			"#/modules/mcp/infrastructure/tokens.server"
		);
		const { resolveUserPermissions } = await import(
			"#/modules/mcp/contracts/permissions"
		);
		const user = await ensureMcpUser(viewer);
		const role: McpRoleName = viewer.isOwner ? "owner" : "standard";
		const permissions = resolveUserPermissions({
			role,
			permissions: user.permissions,
		});
		return {
			signedIn: true,
			user: {
				githubLogin: user.githubLogin,
				name: user.name,
				role,
				permissions,
				active: user.active,
			},
			tokens: await listMcpTokens(user),
			canManageUsers: viewer.isOwner,
		};
	},
);

export const getMcpViewerCapabilitiesFn = createServerFn({
	method: "GET",
}).handler(async (): Promise<McpViewerCapabilities> => {
	const { getViewer } = await import("#/features/auth/auth.server");
	const viewer = await getViewer();
	const { getViewerMcpCapabilities } = await import(
		"#/modules/mcp/infrastructure/tokens.server"
	);
	return getViewerMcpCapabilities(viewer);
});

export const createMcpTokenFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = createTokenSchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message || "无效的令牌参数");
		}
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录后再申请 MCP 令牌");
		const { createMcpToken } = await import(
			"#/modules/mcp/infrastructure/tokens.server"
		);
		return createMcpToken(viewer, ctx.data);
	});

export const revokeMcpTokenFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = tokenIdSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的令牌 ID");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录后再管理 MCP 令牌");
		const { revokeMcpToken } = await import(
			"#/modules/mcp/infrastructure/tokens.server"
		);
		return { revoked: await revokeMcpToken(viewer, ctx.data.id) };
	});

export const listMcpUsersFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.isOwner) {
			return {
				allowed: false as const,
				users: [] as McpUserAdminView[],
			};
		}
		const { listMcpUsers } = await import(
			"#/modules/mcp/infrastructure/tokens.server"
		);
		return { allowed: true as const, users: await listMcpUsers() };
	},
);

export const updateMcpUserFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = updateMcpUserSchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message || "无效的用户权限参数");
		}
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录");
		if (!viewer.isOwner) throw new Error("仅站点所有者可管理 MCP 用户权限");
		const { updateMcpUser } = await import(
			"#/modules/mcp/infrastructure/tokens.server"
		);
		return updateMcpUser(ctx.data);
	});

const requestPermissionsSchema = z.object({
	permissions: z.array(z.string()).min(1, "请至少选择一项权限"),
	reason: z.string().trim().min(4, "请填写申请理由").max(500),
});

export const createMcpAccessRequestFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = requestPermissionsSchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message || "无效的权限申请");
		}
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录后再申请权限");
		const { createAccessRequest } = await import(
			"#/modules/mcp/infrastructure/requests.server"
		);
		return createAccessRequest(viewer, ctx.data);
	});

export const listMyMcpRequestsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) return { signedIn: false as const, requests: [] };
		const { findSiteUserId } = await import("#/features/users/users.server");
		const userId = await findSiteUserId(viewer);
		if (!userId) return { signedIn: true as const, requests: [] };
		const { listMyAccessRequests } = await import(
			"#/modules/mcp/infrastructure/requests.server"
		);
		return {
			signedIn: true as const,
			requests: await listMyAccessRequests(userId),
		};
	},
);

export const listMcpAccessRequestsFn = createServerFn({
	method: "GET",
}).handler(async () => {
	const { getViewer } = await import("#/features/auth/auth.server");
	const viewer = await getViewer();
	if (!viewer.isOwner) return { allowed: false as const, requests: [] };
	const { listAccessRequestsForOwner } = await import(
		"#/modules/mcp/infrastructure/requests.server"
	);
	return {
		allowed: true as const,
		requests: await listAccessRequestsForOwner(),
	};
});

const reviewRequestSchema = z.object({
	id: z.string().trim().min(1),
	action: z.enum(["approve", "reject"]),
	note: z.string().max(500).optional(),
});

export const reviewMcpAccessRequestFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = reviewRequestSchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message || "无效的审批参数");
		}
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.isOwner) throw new Error("仅站点所有者可审批权限申请");
		const { reviewAccessRequest } = await import(
			"#/modules/mcp/infrastructure/requests.server"
		);
		return reviewAccessRequest(viewer, ctx.data);
	});
