import { createServerFn } from "@tanstack/react-start";

export const listExperiencesAdminFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		const { isPrimaryOwnerActor } = await import(
			"#/modules/auth/contracts/actor"
		);
		if (!isPrimaryOwnerActor(actor)) {
			return { allowed: false as const, experiences: [] };
		}
		const { getAdminExperiences } = await import(
			"#/modules/experience/application/experience.service.server"
		);
		return {
			allowed: true as const,
			experiences: await getAdminExperiences(actor),
		};
	},
);

export const createExperienceFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { createExperience } = await import(
			"#/modules/experience/application/experience.service.server"
		);
		return createExperience(ctx.data, actor);
	});

export const updateExperienceFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			typeof data === "object" && data !== null
				? (data as { id?: unknown; experience?: unknown })
				: {};
		if (typeof payload.id !== "string" || !payload.id.trim()) {
			throw new Error("无效的经历 ID");
		}
		return { id: payload.id.trim(), experience: payload.experience };
	})
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { updateExperience } = await import(
			"#/modules/experience/application/experience.service.server"
		);
		return updateExperience(ctx.data.id, ctx.data.experience, actor);
	});

export const deleteExperienceFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const id =
			typeof data === "object" && data !== null && "id" in data
				? (data as { id?: unknown }).id
				: data;
		if (typeof id !== "string" || !id.trim()) throw new Error("无效的经历 ID");
		return id.trim();
	})
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { deleteExperience } = await import(
			"#/modules/experience/application/experience.service.server"
		);
		return { deleted: await deleteExperience(ctx.data, actor) };
	});

export const reorderExperiencesFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const ids =
			typeof data === "object" && data !== null && "ids" in data
				? (data as { ids?: unknown }).ids
				: data;
		if (!Array.isArray(ids) || !ids.every((item) => typeof item === "string")) {
			throw new Error("无效的排序参数");
		}
		return ids as string[];
	})
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { reorderExperiences } = await import(
			"#/modules/experience/application/experience.service.server"
		);
		return { reordered: await reorderExperiences(ctx.data, actor) };
	});
