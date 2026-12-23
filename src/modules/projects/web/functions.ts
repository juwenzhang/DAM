import { createServerFn } from "@tanstack/react-start";

export const listProjectsAdminFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.isOwner) return { allowed: false as const, projects: [] };
		const { getAdminProjects } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return { allowed: true as const, projects: await getAdminProjects() };
	},
);

export const createProjectFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { createProject } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return createProject(ctx.data);
	});

export const updateProjectFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const payload =
			typeof data === "object" && data !== null
				? (data as { id?: unknown; project?: unknown })
				: {};
		if (typeof payload.id !== "string" || !payload.id.trim()) {
			throw new Error("无效的项目 ID");
		}
		return { id: payload.id.trim(), project: payload.project };
	})
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { updateProject } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return updateProject(ctx.data.id, ctx.data.project);
	});

export const deleteProjectFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const id =
			typeof data === "object" && data !== null && "id" in data
				? (data as { id?: unknown }).id
				: data;
		if (typeof id !== "string" || !id.trim()) throw new Error("无效的项目 ID");
		return id.trim();
	})
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { deleteProject } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return { deleted: await deleteProject(ctx.data) };
	});

export const reorderProjectsFn = createServerFn({ method: "POST" })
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
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { reorderProjects } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return { reordered: await reorderProjects(ctx.data) };
	});

export const uploadProjectCoverFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { uploadProjectCoverImage } = await import(
			"#/modules/projects/application/project-cover.service.server"
		);
		return uploadProjectCoverImage(ctx.data);
	});

export const generateProjectCoverPreviewFn = createServerFn({
	method: "POST",
})
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { generateProjectCoverPreview } = await import(
			"#/modules/projects/application/project-cover.service.server"
		);
		return generateProjectCoverPreview(ctx.data);
	});

export const suggestProjectCoverPromptFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { suggestProjectCoverPrompt } = await import(
			"#/modules/projects/application/project-cover.service.server"
		);
		return suggestProjectCoverPrompt(ctx.data);
	});
