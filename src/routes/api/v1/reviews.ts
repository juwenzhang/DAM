import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	assertActorPermission,
	isSignedInActor,
} from "#/modules/auth/contracts/actor";
import { getEditablePost } from "#/modules/blog/application/publish.service.server";
import {
	listPendingReviews,
	reviewPost,
	submitPostForReview,
} from "#/modules/blog/application/review.service.server";
import { reviewApiInputSchema } from "#/modules/blog/contracts/api";
import { apiError, apiJson } from "#/server/http/api-response.server";

export const Route = createFileRoute("/api/v1/reviews")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "posts:review");
				if (scopeError) return scopeError;
				try {
					assertActorPermission(actor, "posts:review");
					const posts = await listPendingReviews(actor);
					return apiJson({ items: posts, total: posts.length });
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
				const parsed = reviewApiInputSchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}

				const { slug, action, note } = parsed.data;
				const requiredScope =
					action === "submit" ? "posts:write" : "posts:review";
				const scopeError = apiKeyScopeError(actor, requiredScope);
				if (scopeError) return scopeError;

				try {
					assertActorPermission(actor, requiredScope);
					if (action === "submit") {
						const existing = await getEditablePost(slug);
						if (!existing) {
							return apiError(404, "post_not_found", "post not found");
						}
						const result = await submitPostForReview({ slug, actor, note });
						return apiJson(result);
					}
					const existing = await getEditablePost(slug);
					if (!existing) {
						return apiError(404, "post_not_found", "post not found");
					}
					const result = await reviewPost({ slug, actor, action, note });
					return apiJson(result);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
