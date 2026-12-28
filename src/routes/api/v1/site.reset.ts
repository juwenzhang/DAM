import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	getSiteAbout,
	getSiteProfile,
	resetSiteAbout,
	resetSiteProfile,
} from "#/modules/site/application/site-content.service.server";

const resetSiteSchema = z.object({
	target: z.enum(["profile", "about"]),
});

export const Route = createFileRoute("/api/v1/site/reset")({
	server: {
		handlers: {
			POST: async ({ request }) => {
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
				const parsed = resetSiteSchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}
				try {
					if (parsed.data.target === "profile") {
						await resetSiteProfile(actor);
					} else {
						await resetSiteAbout(actor);
					}
					const [profile, about] = await Promise.all([
						getSiteProfile(),
						getSiteAbout(),
					]);
					return apiJson({ target: parsed.data.target, profile, about });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
