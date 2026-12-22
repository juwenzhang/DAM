import { createFileRoute } from "@tanstack/react-router";
import { MaterialIconsPage } from "#/features/projects/components/material-icons-page";
import { profileFromMatches } from "#/features/site/root-data";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/projects/material-icons")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.material_icons_meta_title(),
			description: m.material_icons_meta_description(),
			path: "/projects/material-icons",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/projects" },
					{ name: "Material Icons", path: "/projects/material-icons" },
				]),
				jsonLdCollectionPage(
					{
						name: m.material_icons_collection_name(),
						description: m.material_icons_collection_desc(),
						path: "/projects/material-icons",
					},
					profile,
				),
			],
		});
	},
	component: MaterialIconsPage,
});
