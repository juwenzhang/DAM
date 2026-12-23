import { createFileRoute } from "@tanstack/react-router";
import {
	getSiteAbout,
	getSiteProfile,
} from "#/modules/site/application/site-content.service.server";
import { apiJson } from "#/server/http/api-response.server";

export const Route = createFileRoute("/api/v1/site")({
	server: {
		handlers: {
			GET: async () => {
				const [profile, about] = await Promise.all([
					getSiteProfile(),
					getSiteAbout(),
				]);
				return apiJson(
					{ profile, about },
					{
						cacheControl:
							"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
					},
				);
			},
		},
	},
});
