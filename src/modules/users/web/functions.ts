import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SiteUserAdminView } from "#/modules/users/contracts/user";

const updateRoleSchema = z.object({
	id: z.string().trim().min(1).max(64),
	role: z.enum(["owner", "user"]),
});

export const listSiteUsersFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		if (!actor.isOwner) {
			return {
				allowed: false as const,
				users: [] as SiteUserAdminView[],
			};
		}
		const { listSiteUsersForActor } = await import(
			"#/modules/users/application/user.service.server"
		);
		return {
			allowed: true as const,
			users: await listSiteUsersForActor(actor),
		};
	},
);

export const updateSiteUserRoleFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = updateRoleSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的用户角色参数");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { updateSiteUserRoleForActor } = await import(
			"#/modules/users/application/user.service.server"
		);
		return updateSiteUserRoleForActor(await requireOwnerActor(), ctx.data);
	});
