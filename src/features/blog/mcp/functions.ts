import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { McpRoleName } from "./permissions";
import type {
	McpAccessOverview,
	McpUserAdminView,
	McpViewerCapabilities,
} from "./types";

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

		const { ensureMcpUser, listMcpTokens } = await import("./tokens.server");
		const { resolveUserPermissions } = await import("./permissions");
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
	const { getViewerMcpCapabilities } = await import("./tokens.server");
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
		const { createMcpToken } = await import("./tokens.server");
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
		const { revokeMcpToken } = await import("./tokens.server");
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
		const { listMcpUsers } = await import("./tokens.server");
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
		const { updateMcpUser } = await import("./tokens.server");
		return updateMcpUser(ctx.data);
	});
