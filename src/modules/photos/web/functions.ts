import { createServerFn } from "@tanstack/react-start";
import {
	getRequestActor,
	requirePrimaryOwnerActor,
} from "#/modules/auth/application/actor.service.server";
import { isPrimaryOwnerActor } from "#/modules/auth/contracts/actor";
import {
	createPhotoForActor,
	deletePhotoForActor,
	getAdminPhotoWall,
	getPublicPhotoWall,
	reorderPhotosForActor,
	updatePhotoForActor,
} from "#/modules/photos/application/photo-wall.service.server";
import type { PhotoWallItemView } from "#/modules/photos/domain/photo";

export const getPhotoWallFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<PhotoWallItemView[]> => getPublicPhotoWall(),
);

export const getPhotoWallAdminFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<
		| { allowed: true; items: PhotoWallItemView[] }
		| { allowed: false; items: PhotoWallItemView[] }
	> => {
		const actor = await getRequestActor();
		if (!isPrimaryOwnerActor(actor)) {
			return { allowed: false as const, items: [] };
		}
		try {
			const items = await getAdminPhotoWall(actor);
			return { allowed: true as const, items };
		} catch {
			return { allowed: true as const, items: [] };
		}
	},
);

export const createPhotoFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const actor = await requirePrimaryOwnerActor();
		return createPhotoForActor(ctx.data, actor);
	});

export const updatePhotoFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			typeof data === "object" && data !== null
				? (data as { id?: unknown; photo?: unknown })
				: {};
		if (typeof payload.id !== "string" || !payload.id.trim()) {
			throw new Error("照片 ID 无效");
		}
		return { id: payload.id.trim(), photo: payload.photo };
	})
	.handler(async (ctx) => {
		const actor = await requirePrimaryOwnerActor();
		return updatePhotoForActor(ctx.data.id, ctx.data.photo, actor);
	});

export const deletePhotoFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const id =
			typeof data === "object" && data !== null && "id" in data
				? (data as { id?: unknown }).id
				: data;
		if (typeof id !== "string" || !id.trim()) throw new Error("照片 ID 无效");
		return id.trim();
	})
	.handler(async (ctx) => {
		const actor = await requirePrimaryOwnerActor();
		return { deleted: await deletePhotoForActor(ctx.data, actor) };
	});

export const reorderPhotosFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const ids =
			typeof data === "object" && data !== null && "ids" in data
				? (data as { ids?: unknown }).ids
				: data;
		if (!Array.isArray(ids) || !ids.every((item) => typeof item === "string")) {
			throw new Error("照片排序参数无效");
		}
		return ids as string[];
	})
	.handler(async (ctx) => {
		const actor = await requirePrimaryOwnerActor();
		return { reordered: await reorderPhotosForActor(ctx.data, actor) };
	});
