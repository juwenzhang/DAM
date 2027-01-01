import type { ApiKeyOverview } from "@dam/contracts/auth/api-key";
import { API_KEY_SCOPES } from "@dam/contracts/auth/api-key";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const createApiKeySchema = z.object({
	name: z.string().trim().min(1, "请填写 API Key 名称").max(64),
	scopes: z.array(z.string()).min(1, "请至少选择一项权限"),
	expiresInDays: z.number().int().min(1).max(366),
});

const updateApiKeySchema = z
	.object({
		id: z.string().trim().min(1).max(64),
		name: z
			.string()
			.trim()
			.min(1, "请填写 API Key 名称")
			.max(64, "API Key 名称最长 64 个字符")
			.optional(),
		scopes: z
			.array(z.enum(API_KEY_SCOPES))
			.min(1, "请至少选择一项权限")
			.optional(),
	})
	.refine((data) => data.name !== undefined || data.scopes !== undefined, {
		message: "请至少提供名称或权限中的一项",
	});

const revokeApiKeySchema = z.object({
	id: z.string().trim().min(1).max(64),
});

export const getApiKeysFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<ApiKeyOverview> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { getApiKeyOverviewForActor } = await import(
			"#/modules/auth/application/api-key.service.server"
		);
		return getApiKeyOverviewForActor(await getRequestActor());
	},
);

export const createApiKeyFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = createApiKeySchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message || "无效的 API Key 参数");
		}
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { createApiKeyForActor } = await import(
			"#/modules/auth/application/api-key.service.server"
		);
		try {
			return await createApiKeyForActor(await getRequestActor(), ctx.data);
		} catch (error) {
			console.error(
				"[api-key] 创建 API Key 失败：",
				error instanceof Error ? error.message : error,
			);
			throw error;
		}
	});

export const revokeApiKeyFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = revokeApiKeySchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的 API Key ID");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { revokeApiKeyForActor } = await import(
			"#/modules/auth/application/api-key.service.server"
		);
		return {
			revoked: await revokeApiKeyForActor(await getRequestActor(), ctx.data.id),
		};
	});

export const updateApiKeyFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = updateApiKeySchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message || "无效的 API Key 参数");
		}
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { updateApiKeyForActor } = await import(
			"#/modules/auth/application/api-key.service.server"
		);
		const { id, ...input } = ctx.data;
		const apiKey = await updateApiKeyForActor(
			await getRequestActor(),
			id,
			input,
		);
		if (!apiKey) throw new Error("API Key 不存在或已删除");
		return { apiKey };
	});
