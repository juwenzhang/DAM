import { createServerFn } from "@tanstack/react-start";
import type { ProjectSeed } from "#/modules/projects/domain/project";
import type { SiteAboutContent } from "#/modules/site/domain/about";
import type { SiteProfileData } from "#/modules/site/domain/profile";

export interface SiteBootstrapData {
	profile: SiteProfileData;
	projects: ProjectSeed[];
	about: SiteAboutContent;
}

export const getSiteBootstrapFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<SiteBootstrapData> => {
		const { getPublicProjects } = await import(
			"#/modules/projects/application/project.service.server"
		);
		const { getSiteAbout, getSiteProfile } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		const [profile, projects, about] = await Promise.all([
			getSiteProfile(),
			getPublicProjects(),
			getSiteAbout(),
		]);
		return { profile, projects, about };
	},
);

export const updateSiteProfileFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => data)
	.handler(async (ctx) => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		const viewer = await requireOwner();
		const { updateSiteProfile } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		return updateSiteProfile(ctx.data, { login: viewer.login ?? viewer.name });
	});

export const resetSiteProfileFn = createServerFn({ method: "POST" }).handler(
	async () => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		const viewer = await requireOwner();
		const { resetSiteProfile } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		return resetSiteProfile({ login: viewer.login ?? viewer.name });
	},
);

export const getSiteAboutEditorFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.isOwner) {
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
		const { requireOwner } = await import("#/features/auth/auth.server");
		const viewer = await requireOwner();
		const { updateSiteAbout } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		return updateSiteAbout(ctx.data, { login: viewer.login ?? viewer.name });
	});

export const resetSiteAboutFn = createServerFn({ method: "POST" }).handler(
	async () => {
		const { requireOwner } = await import("#/features/auth/auth.server");
		const viewer = await requireOwner();
		const { resetSiteAbout } = await import(
			"#/modules/site/application/site-content.service.server"
		);
		return resetSiteAbout({ login: viewer.login ?? viewer.name });
	},
);
