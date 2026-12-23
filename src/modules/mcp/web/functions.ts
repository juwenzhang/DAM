import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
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
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { getMcpAccessOverviewForActor } = await import(
			"#/modules/mcp/application/access.service.server"
		);
		return getMcpAccessOverviewForActor(await getRequestActor());
	},
);

export const getMcpViewerCapabilitiesFn = createServerFn({
	method: "GET",
}).handler(async (): Promise<McpViewerCapabilities> => {
	const { getRequestActor } = await import(
		"#/modules/auth/application/actor.service.server"
	);
	const { getActorMcpCapabilities } = await import(
		"#/modules/mcp/application/capabilities.server"
	);
	return getActorMcpCapabilities(await getRequestActor());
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
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { createMcpTokenForActor } = await import(
			"#/modules/mcp/application/access.service.server"
		);
		return createMcpTokenForActor(await getRequestActor(), ctx.data);
	});

export const revokeMcpTokenFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = tokenIdSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的令牌 ID");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { revokeMcpTokenForActor } = await import(
			"#/modules/mcp/application/access.service.server"
		);
		return {
			revoked: await revokeMcpTokenForActor(
				await getRequestActor(),
				ctx.data.id,
			),
		};
	});

export const listMcpUsersFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		if (!actor.isOwner) {
			return {
				allowed: false as const,
				users: [] as McpUserAdminView[],
			};
		}
		const { listMcpUsersForActor } = await import(
			"#/modules/mcp/application/access.service.server"
		);
		return { allowed: true as const, users: await listMcpUsersForActor(actor) };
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
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { updateMcpUserForActor } = await import(
			"#/modules/mcp/application/access.service.server"
		);
		return updateMcpUserForActor(await requireOwnerActor(), ctx.data);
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
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { createAccessRequestForActor } = await import(
			"#/modules/mcp/application/access.service.server"
		);
		return createAccessRequestForActor(await getRequestActor(), ctx.data);
	});

export const listMyMcpRequestsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { listMyAccessRequestsForActor } = await import(
			"#/modules/mcp/application/access.service.server"
		);
		return listMyAccessRequestsForActor(await getRequestActor());
	},
);

export const listMcpAccessRequestsFn = createServerFn({
	method: "GET",
}).handler(async () => {
	const { getRequestActor } = await import(
		"#/modules/auth/application/actor.service.server"
	);
	const actor = await getRequestActor();
	if (!actor.isOwner) return { allowed: false as const, requests: [] };
	const { listAccessRequestsForOwnerActor } = await import(
		"#/modules/mcp/application/access.service.server"
	);
	return {
		allowed: true as const,
		requests: await listAccessRequestsForOwnerActor(actor),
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
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { reviewAccessRequestForActor } = await import(
			"#/modules/mcp/application/access.service.server"
		);
		return reviewAccessRequestForActor(await requireOwnerActor(), ctx.data);
	});
