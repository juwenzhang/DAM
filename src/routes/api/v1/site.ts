import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	getSiteAbout,
	getSiteProfile,
	updateSiteAbout,
	updateSiteProfile,
} from "#/modules/site/application/site-content.service.server";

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

			PATCH: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "site:write");
				if (scopeError) return scopeError;

				let body: unknown;
				try {
					body = await request.json();
				} catch {
					return apiError(
						400,
						"invalid_json",
						"Request body must be valid JSON",
					);
				}
				if (!body || typeof body !== "object" || Array.isArray(body)) {
					return apiError(
						400,
						"invalid_body",
						"Request body must be a JSON object",
					);
				}
				const record = body as Record<string, unknown>;
				const hasProfile = Object.hasOwn(record, "profile");
				const hasAbout = Object.hasOwn(record, "about");
				if (!hasProfile && !hasAbout) {
					return apiError(400, "invalid_body", "profile or about is required");
				}
				try {
					if (hasProfile) await updateSiteProfile(record.profile, actor);
					if (hasAbout) await updateSiteAbout(record.about, actor);
					const [profile, about] = await Promise.all([
						getSiteProfile(),
						getSiteAbout(),
					]);
					return apiJson({ profile, about });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
