import { createServerFn } from "@tanstack/react-start";
import type { PhotoWallEntryView } from "#/modules/photos/domain/photo";

export const getPhotoWallFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<PhotoWallEntryView[]> => {
		const { getPublicPhotoWall } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		return getPublicPhotoWall();
	},
);

export const getPhotoWallAdminFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<
		| { allowed: true; entries: PhotoWallEntryView[] }
		| { allowed: false; entries: PhotoWallEntryView[] }
	> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { isPrimaryOwnerActor } = await import(
			"#/modules/auth/contracts/actor"
		);
		const actor = await getRequestActor();
		if (!isPrimaryOwnerActor(actor)) {
			return { allowed: false as const, entries: [] };
		}
		try {
			const { getAdminPhotoWall } = await import(
				"#/modules/photos/application/photo-wall.service.server"
			);
			const entries = await getAdminPhotoWall(actor);
			return { allowed: true as const, entries };
		} catch {
			return { allowed: true as const, entries: [] };
		}
	},
);

export const createPhotoFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { createPhotoForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return createPhotoForActor(ctx.data, actor);
	});

export const createPhotoSetFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { createPhotoSetForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return createPhotoSetForActor(ctx.data, actor);
	});

export const addPhotoSetItemFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			typeof data === "object" && data !== null
				? (data as { setId?: unknown })
				: {};
		if (typeof payload.setId !== "string" || !payload.setId.trim()) {
			throw new Error("照片集 ID 无效");
		}
		return { setId: payload.setId.trim(), photo: data };
	})
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { addPhotoSetItemForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return addPhotoSetItemForActor(ctx.data.setId, ctx.data.photo, actor);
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
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { updatePhotoForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return updatePhotoForActor(ctx.data.id, ctx.data.photo, actor);
	});

export const updatePhotoSetFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			typeof data === "object" && data !== null
				? (data as { id?: unknown; photoSet?: unknown })
				: {};
		if (typeof payload.id !== "string" || !payload.id.trim()) {
			throw new Error("照片集 ID 无效");
		}
		return { id: payload.id.trim(), photoSet: payload.photoSet };
	})
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { updatePhotoSetForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return updatePhotoSetForActor(ctx.data.id, ctx.data.photoSet, actor);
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
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { deletePhotoForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return { deleted: await deletePhotoForActor(ctx.data, actor) };
	});

export const deletePhotoSetFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const id =
			typeof data === "object" && data !== null && "id" in data
				? (data as { id?: unknown }).id
				: data;
		if (typeof id !== "string" || !id.trim()) {
			throw new Error("照片集 ID 无效");
		}
		return id.trim();
	})
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { deletePhotoSetForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return { deleted: await deletePhotoSetForActor(ctx.data, actor) };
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
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { reorderPhotosForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return { reordered: await reorderPhotosForActor(ctx.data, actor) };
	});

export const reorderPhotoSetItemsFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			typeof data === "object" && data !== null
				? (data as { setId?: unknown; ids?: unknown })
				: {};
		if (typeof payload.setId !== "string" || !payload.setId.trim()) {
			throw new Error("照片集 ID 无效");
		}
		if (
			!Array.isArray(payload.ids) ||
			!payload.ids.every((item) => typeof item === "string")
		) {
			throw new Error("照片排序参数无效");
		}
		return { setId: payload.setId.trim(), ids: payload.ids as string[] };
	})
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { reorderPhotoSetItemsForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return {
			reordered: await reorderPhotoSetItemsForActor(
				ctx.data.setId,
				ctx.data.ids,
				actor,
			),
		};
	});

export const reorderPhotoWallEntriesFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			typeof data === "object" && data !== null
				? (data as { entries?: unknown })
				: {};
		if (!Array.isArray(payload.entries)) {
			throw new Error("照片墙排序参数无效");
		}
		const entries = payload.entries.map((entry) => {
			if (!entry || typeof entry !== "object") {
				throw new Error("照片墙排序参数无效");
			}
			const { kind, id } = entry as { kind?: unknown; id?: unknown };
			if ((kind !== "photo" && kind !== "set") || typeof id !== "string") {
				throw new Error("照片墙排序参数无效");
			}
			return { kind, id };
		});
		return entries as Array<{ kind: "photo" | "set"; id: string }>;
	})
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { reorderPhotoWallEntriesForActor } = await import(
			"#/modules/photos/application/photo-wall.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		return {
			reordered: await reorderPhotoWallEntriesForActor(ctx.data, actor),
		};
	});
