import { createFileRoute } from "@tanstack/react-router";
import {
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	getSiteAbout,
	getSiteProfile,
} from "#/modules/site/application/site-content.service.server";
import { apiJson } from "#/server/http/api-response.server";

export const Route = createFileRoute("/api/v1/site")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const scopeError = apiKeyScopeError(resolution.actor, "site:read");
				if (scopeError) return scopeError;

				const [profile, about] = await Promise.all([
					getSiteProfile(),
					getSiteAbout(),
				]);
				return apiJson(
					{ profile, about },
					resolution.actor.kind === "anonymous"
						? {
								cacheControl:
									"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
							}
						: {
								cacheControl: "private, no-store",
								headers: { Vary: "Cookie, Authorization" },
							},
				);
			},
		},
	},
});
