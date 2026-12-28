import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	createExperience,
	getAdminExperiences,
	getPublicExperiences,
} from "#/modules/experience/application/experience.service.server";

export const Route = createFileRoute("/api/v1/experiences")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				const scopeError = apiKeyScopeError(actor, "experiences:read");
				if (scopeError) return scopeError;

				const url = new URL(request.url);
				const adminParam = url.searchParams.get("admin");
				const adminMode = adminParam === "true" || adminParam === "1";

				if (adminMode) {
					if (!isSignedInActor(actor)) {
						return apiError(401, "unauthorized", "Authentication required");
					}
					try {
						const items = await getAdminExperiences(actor);
						return apiJson(
							{ items, total: items.length },
							{
								cacheControl: "private, no-store",
								headers: { Vary: "Cookie, Authorization" },
							},
						);
					} catch (error) {
						return apiErrorFromUnknown(error);
					}
				}

				try {
					const items = await getPublicExperiences();
					return apiJson(
						{ items, total: items.length },
						actor.kind === "anonymous"
							? {
									cacheControl:
										"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
								}
							: {
									cacheControl: "private, no-store",
									headers: { Vary: "Cookie, Authorization" },
								},
					);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},

			POST: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "experiences:write");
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
				try {
					const experience = await createExperience(body, actor);
					return apiJson(experience, { status: 201 });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
