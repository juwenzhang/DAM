import { createServerFn } from "@tanstack/react-start";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import {
	getCollaboratorPanelForActor,
	invitePostCollaboratorForActor,
} from "#/modules/blog/application/collaborator.service.server";

export const inviteCollaboratorFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			data && typeof data === "object"
				? (data as { slug?: unknown; userId?: unknown })
				: {};
		if (typeof payload.slug !== "string" || !payload.slug.trim()) {
			throw new Error("无效的文章 slug");
		}
		if (typeof payload.userId !== "string" || !payload.userId.trim()) {
			throw new Error("无效的用户 ID");
		}
		return {
			slug: payload.slug.trim().toLowerCase(),
			userId: payload.userId.trim(),
		};
	})
	.handler(async (ctx) => {
		const actor = await getRequestActor();
		return invitePostCollaboratorForActor(ctx.data, actor);
	});

export const getCollaboratorPanelFn = createServerFn({ method: "GET" })
	.validator((data: unknown) => {
		if (typeof data !== "string" || !data.trim()) {
			throw new Error("无效的文章 slug");
		}
		return data.trim().toLowerCase();
	})
	.handler(async (ctx) => {
		const actor = await getRequestActor();
		return getCollaboratorPanelForActor(ctx.data, actor);
	});
