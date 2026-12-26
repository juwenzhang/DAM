import { createServerFn } from "@tanstack/react-start";

export const listProjectsAdminFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		const { isPrimaryOwnerActor } = await import(
			"#/modules/auth/contracts/actor"
		);
		if (!isPrimaryOwnerActor(actor)) {
			return { allowed: false as const, projects: [] };
		}
		const { getAdminProjects } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return { allowed: true as const, projects: await getAdminProjects(actor) };
	},
);

export const createProjectFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { createProject } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return createProject(ctx.data, actor);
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
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { updateProject } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return updateProject(ctx.data.id, ctx.data.project, actor);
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
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { deleteProject } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return { deleted: await deleteProject(ctx.data, actor) };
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
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { reorderProjects } = await import(
			"#/modules/projects/application/project.service.server"
		);
		return { reordered: await reorderProjects(ctx.data, actor) };
	});

export const uploadProjectCoverFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { uploadProjectCoverImage } = await import(
			"#/modules/projects/application/project-cover.service.server"
		);
		return uploadProjectCoverImage(ctx.data, actor);
	});

export const generateProjectCoverPreviewFn = createServerFn({
	method: "POST",
})
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { generateProjectCoverPreview } = await import(
			"#/modules/projects/application/project-cover.service.server"
		);
		return generateProjectCoverPreview(ctx.data, actor);
	});

export const suggestProjectCoverPromptFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { suggestProjectCoverPrompt } = await import(
			"#/modules/projects/application/project-cover.service.server"
		);
		return suggestProjectCoverPrompt(ctx.data, actor);
	});

const SAFE_PROJECT_OWNER = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const SAFE_PROJECT_REPO = /^[A-Za-z0-9._-]{1,100}$/;

/** 读取后台维护的项目详情 Markdown 并渲染为安全 HTML（概览页使用） */
export const getProjectDetailFn = createServerFn({ method: "GET" })
	.validator((data: unknown) => {
		const payload =
			typeof data === "object" && data !== null
				? (data as Record<string, unknown>)
				: {};
		const owner = typeof payload.owner === "string" ? payload.owner.trim() : "";
		const repo = typeof payload.repo === "string" ? payload.repo.trim() : "";
		if (!SAFE_PROJECT_OWNER.test(owner) || !SAFE_PROJECT_REPO.test(repo)) {
			throw new Error("无效的项目参数");
		}
		return {
			owner,
			repo,
			lang: payload.lang === "en" ? ("en" as const) : ("zh" as const),
		};
	})
	.handler(async (ctx): Promise<{ html: string }> => {
		const { getPublicProjects } = await import(
			"#/modules/projects/application/project.service.server"
		);
		const { renderMarkdownForActor } = await import(
			"#/modules/blog/application/markdown.service.server"
		);
		const { ANONYMOUS_ACTOR } = await import("#/modules/auth/contracts/actor");
		const projects = await getPublicProjects();
		const project = projects.find(
			(item) => item.owner === ctx.data.owner && item.repo === ctx.data.repo,
		);
		if (!project) return { html: "" };
		const zh = project.detailMarkdown?.trim() ?? "";
		const en = project.detailMarkdownEn?.trim() ?? "";
		const markdown = ctx.data.lang === "en" ? en || zh : zh || en;
		if (!markdown) return { html: "" };
		const rendered = await renderMarkdownForActor(markdown, ANONYMOUS_ACTOR);
		return { html: rendered.html };
	});
