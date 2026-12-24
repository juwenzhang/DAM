import { createServerFn } from "@tanstack/react-start";
import type { Viewer } from "#/modules/auth/contracts/viewer";

export const getViewerFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<Viewer> => {
		const { getViewer } = await import(
			"#/modules/auth/application/auth.service.server"
		);
		const viewer = await getViewer();
		if (!viewer.signedIn) return viewer;
		const { ensureSiteUser } = await import(
			"#/modules/users/infrastructure/users.server"
		);
		const siteUser = await ensureSiteUser(viewer).catch(() => null);
		if (String(siteUser?.role) === "OWNER" && !viewer.isOwner) {
			// DB 站长角色只扩大后台入口，不提升为主所有者
			return { ...viewer, isOwner: true };
		}
		return viewer;
	},
);
