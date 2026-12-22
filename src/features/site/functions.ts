import { createServerFn } from "@tanstack/react-start";
import type { SiteProfileData } from "#/data/profile";
import type { ProjectSeed } from "#/data/projects";

export interface SiteBootstrapData {
	profile: SiteProfileData;
	projects: ProjectSeed[];
}

export const getSiteBootstrapFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<SiteBootstrapData> => {
		const { getPublicProjects, getSiteProfile } = await import(
			"./content.server"
		);
		const [profile, projects] = await Promise.all([
			getSiteProfile(),
			getPublicProjects(),
		]);
		return { profile, projects };
	},
);

export const updateSiteProfileFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		const viewer = await requireOwner();
		const { updateSiteProfile } = await import("./content.server");
		return updateSiteProfile(ctx.data, { login: viewer.login ?? viewer.name });
	});

export const resetSiteProfileFn = createServerFn({ method: "POST" }).handler(
	async () => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		const viewer = await requireOwner();
		const { resetSiteProfile } = await import("./content.server");
		return resetSiteProfile({ login: viewer.login ?? viewer.name });
	},
);

export const listProjectsAdminFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.isOwner) return { allowed: false as const, projects: [] };
		const { getAdminProjects } = await import("./content.server");
		return { allowed: true as const, projects: await getAdminProjects() };
	},
);

export const createProjectFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		await requireOwner();
		const { createProject } = await import("./content.server");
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
		const { updateProject } = await import("./content.server");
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
		const { deleteProject } = await import("./content.server");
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
		const { reorderProjects } = await import("./content.server");
		return { reordered: await reorderProjects(ctx.data) };
	});
