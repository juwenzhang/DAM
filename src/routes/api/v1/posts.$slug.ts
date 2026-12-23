import { createFileRoute } from "@tanstack/react-router";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { isSignedInActor } from "#/modules/auth/contracts/actor";
import { findBlogPostForActor } from "#/modules/blog/application/post-query.service.server";
import type { PublicPostDetail } from "#/modules/blog/contracts/api";
import { buildPostPreview } from "#/modules/blog/domain/preview";
import { apiError, apiJson } from "#/server/http/api-response.server";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const Route = createFileRoute("/api/v1/posts/$slug")({
	server: {
		handlers: {
			GET: async ({ params }) => {
				const slug = params.slug?.trim().toLowerCase() ?? "";
				if (!SLUG_PATTERN.test(slug)) {
					return apiError(400, "invalid_slug", "post slug is invalid");
				}

				const actor = await getRequestActor();
				const post = await findBlogPostForActor(slug, actor);
				if (!post) {
					return apiError(404, "post_not_found", "post not found");
				}

				const { filePath: _filePath, ...safePost } = post;
				let detail: PublicPostDetail;
				if (isSignedInActor(actor)) {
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
					headers: { Vary: "Cookie" },
				});
			},
		},
	},
});
