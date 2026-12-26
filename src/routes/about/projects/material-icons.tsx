import { createFileRoute } from "@tanstack/react-router";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { MaterialIconsPage } from "#/modules/projects/web/components/material-icons-page";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/about/projects/material-icons")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.material_icons_meta_title(),
			description: m.material_icons_meta_description(),
			path: "/about/projects/material-icons",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/about/projects" },
					{ name: "Material Icons", path: "/about/projects/material-icons" },
				]),
				jsonLdCollectionPage(
					{
						name: m.material_icons_collection_name(),
						description: m.material_icons_collection_desc(),
						path: "/about/projects/material-icons",
					},
					profile,
				),
			],
		});
	},
	component: MaterialIconsPage,
});
