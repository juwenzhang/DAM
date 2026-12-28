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
	createPostShareLink,
	listShareTokensForAdmin,
} from "#/modules/blog/application/share.service.server";

const createShareLinkSchema = z.object({
	slug: z
		.string()
		.trim()
		.toLowerCase()
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug is invalid"),
	maxUses: z.number().int().min(1).max(100).optional(),
	expiresInDays: z.number().int().min(1).max(30).optional(),
});

export const Route = createFileRoute("/api/v1/share-links")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "share:read");
				if (scopeError) return scopeError;
				try {
					const items = await listShareTokensForAdmin(actor);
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
			},

			POST: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "share:write");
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
				const parsed = createShareLinkSchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}
				try {
					const result = await createPostShareLink(parsed.data.slug, actor, {
						maxUses: parsed.data.maxUses,
						expiresInDays: parsed.data.expiresInDays,
					});
					return apiJson(result, { status: 201 });
				} catch (error) {
					if (error instanceof Error && error.message.includes("文章不存在")) {
						return apiError(404, "post_not_found", "post not found");
					}
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
