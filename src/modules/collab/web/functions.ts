import { createServerFn } from "@tanstack/react-start";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { createCollabSessionForActor } from "#/modules/collab/application/collab.service.server";

export const createCollabSessionFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			data && typeof data === "object" ? (data as { slug?: unknown }) : {};
		if (typeof payload.slug !== "string" || !payload.slug.trim()) {
			throw new Error("无效的文章 slug");
		}
		return payload.slug.trim().toLowerCase();
	})
	.handler(async (ctx) => {
		const actor = await getRequestActor();
		return createCollabSessionForActor(ctx.data, actor);
	});
