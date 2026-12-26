import { createServerFn } from "@tanstack/react-start";
import type { ProjectSeed } from "#/modules/projects/contracts/project";
import type { SiteBootstrapData } from "#/modules/site/contracts/site";

export type { SiteBootstrapData } from "#/modules/site/contracts/site";

export const getSiteBootstrapFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<SiteBootstrapData> => {
		const { getPublicProjects } = await import(
			"#/modules/projects/application/project.service.server"
		);
		const { getSiteAbout, getSiteProfile } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		const { getPublicExperiences } = await import(
			"#/modules/experience/application/experience.service.server"
		);
		const [profile, projects, experiences, about] = await Promise.all([
			getSiteProfile(),
			getPublicProjects(),
			getPublicExperiences(),
			getSiteAbout(),
		]);
		return { profile, projects, experiences, about };
	},
);

export const updateSiteProfileFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { updateSiteProfile } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		return updateSiteProfile(ctx.data, actor);
	});

export const resetSiteProfileFn = createServerFn({ method: "POST" }).handler(
	async () => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { resetSiteProfile } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		return resetSiteProfile(actor);
	},
);

export const getSiteAboutEditorFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		const { isPrimaryOwnerActor } = await import(
			"#/modules/auth/contracts/actor"
		);
		if (!isPrimaryOwnerActor(actor)) {
			return {
				allowed: false as const,
				about: null,
				projects: [] as ProjectSeed[],
			};
		}
		const { getPublicProjects } = await import(
			"#/modules/projects/application/project.service.server"
		);
		const { getSiteAbout } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		const [about, projects] = await Promise.all([
			getSiteAbout(),
			getPublicProjects(),
		]);
		return { allowed: true as const, about, projects };
	},
);

export const updateSiteAboutFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { updateSiteAbout } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		return updateSiteAbout(ctx.data, actor);
	});

export const resetSiteAboutFn = createServerFn({ method: "POST" }).handler(
	async () => {
		const { requirePrimaryOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requirePrimaryOwnerActor();
		const { resetSiteAbout } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		return resetSiteAbout(actor);
	},
);
