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
import { findBlogPostForActor } from "#/modules/blog/application/post-query.service.server";
import { deletePost } from "#/modules/blog/application/publish.service.server";
import type { PublicPostDetail } from "#/modules/blog/contracts/api";
import { buildPostPreview } from "#/modules/blog/domain/preview";
import { apiError, apiJson } from "#/server/http/api-response.server";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const Route = createFileRoute("/api/v1/posts/$slug")({
	server: {
		handlers: {
			GET: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				const scopeError = apiKeyScopeError(actor, "posts:read");
				if (scopeError) return scopeError;

				const slug = params.slug?.trim().toLowerCase() ?? "";
				if (!SLUG_PATTERN.test(slug)) {
					return apiError(400, "invalid_slug", "post slug is invalid");
				}

				const post = await findBlogPostForActor(slug, actor);
				if (!post) {
					return apiError(404, "post_not_found", "post not found");
				}

				const { filePath: _filePath, ...safePost } = post;
				const canReadFull =
					actor.kind === "api-key" ? true : isSignedInActor(actor);
				let detail: PublicPostDetail;
				if (canReadFull) {
					detail = { ...safePost, restricted: false };
				} else {
					const preview = buildPostPreview(post.html, post.toc);
					detail = {
						...safePost,
						html: preview.html,
						toc: preview.toc,
						restricted: true,
					};
				}

				return apiJson(detail, {
					cacheControl: "private, no-store",
					headers: { Vary: "Cookie, Authorization" },
				});
			},

			DELETE: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const slug = params.slug?.trim().toLowerCase() ?? "";
				if (!SLUG_PATTERN.test(slug)) {
					return apiError(400, "invalid_slug", "post slug is invalid");
				}
				try {
					const scopeError = apiKeyScopeError(actor, "posts:delete");
					if (scopeError) return scopeError;
					assertActorPermission(actor, "posts:delete");
					const result = await deletePost(slug, actor);
					if (!result) {
						return apiError(404, "post_not_found", "post not found");
					}
					return apiJson(result);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
