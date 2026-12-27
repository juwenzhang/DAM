import { createFileRoute } from "@tanstack/react-router";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import {
	getPhotoWallAdminFn,
	getPhotoWallFn,
} from "#/modules/photos/web/functions";
import { PhotoWall } from "#/modules/photos/web/photo-wall";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/about/photos")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		return pageHead({
			title: m.photos_meta_title(),
			description: m.photos_meta_description(),
			path: "/about/photos",
			jsonLd: [
				jsonLdCollectionPage(
					{
						name: m.photos_collection_name(),
						description: m.photos_meta_description(),
						path: "/about/photos",
					},
					profile,
				),
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_about(), path: "/about" },
					{ name: m.photos_collection_name(), path: "/about/photos" },
				]),
			],
		});
	},
	loader: async () => {
		const [photos, admin] = await Promise.all([
			getPhotoWallFn(),
			getPhotoWallAdminFn(),
		]);
		return { entries: photos, admin };
	},
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: PhotoWallPage,
});

function PhotoWallPage() {
	const { entries, admin } = Route.useLoaderData();
	return (
		<PhotoWall
			entries={entries}
			adminEntries={admin.entries}
			canEdit={admin.allowed}
		/>
	);
}
