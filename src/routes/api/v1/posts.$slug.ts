import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyAnyScopeError,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	assertActorPermission,
	hasActorPermission,
	isSignedInActor,
} from "#/modules/auth/contracts/actor";
import { findBlogPostForActor } from "#/modules/blog/application/post-query.service.server";
import {
	assertCanSavePost,
	deletePost,
	getEditablePost,
	getEditablePostForActor,
	normalizeTags,
	publishPost,
} from "#/modules/blog/application/publish.service.server";
import {
	type PublicPostDetail,
	postApiPatchSchema,
} from "#/modules/blog/contracts/api";
import type { PostEditorInput } from "#/modules/blog/contracts/post";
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
				const slug = params.slug?.trim().toLowerCase() ?? "";
				if (!SLUG_PATTERN.test(slug)) {
					return apiError(400, "invalid_slug", "post slug is invalid");
				}

				const url = new URL(request.url);
				const source = url.searchParams.get("source");
				if (source === "true" || source === "1") {
					if (!isSignedInActor(actor)) {
						return apiError(401, "unauthorized", "Authentication required");
					}
					const scopeError = apiKeyAnyScopeError(actor, [
						"posts:read_own",
						"posts:read_draft",
					]);
					if (scopeError) return scopeError;
					const editable = await getEditablePostForActor(slug, actor);
					if (!editable) {
						return apiError(404, "post_not_found", "post not found");
					}
					return apiJson(editable, {
						cacheControl: "private, no-store",
						headers: { Vary: "Cookie, Authorization" },
					});
				}

				const scopeError = apiKeyScopeError(actor, "posts:read");
				if (scopeError) return scopeError;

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

			PATCH: async ({ request, params }) => {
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
				const writeScopeError = apiKeyScopeError(actor, "posts:write");
				if (writeScopeError) return writeScopeError;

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
				const parsed = postApiPatchSchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}

				try {
					const existing = await getEditablePost(slug);
					if (!existing) {
						return apiError(404, "post_not_found", "post not found");
					}
					await assertCanSavePost(actor, slug);
					assertActorPermission(actor, "posts:write");

					const canManageAny =
						actor.isOwner || hasActorPermission(actor, "posts:read_draft");
					let targetStatus = parsed.data.status ?? existing.status;
					if (!canManageAny) {
						if (parsed.data.status === "published") {
							const publishScopeError = apiKeyScopeError(
								actor,
								"posts:publish",
							);
							if (publishScopeError) return publishScopeError;
							assertActorPermission(actor, "posts:publish");
						} else if (
							existing.status === "published" &&
							parsed.data.status === undefined
						) {
							targetStatus = "pending_review";
						}
					} else if (targetStatus === "published") {
						const publishScopeError = apiKeyScopeError(actor, "posts:publish");
						if (publishScopeError) return publishScopeError;
						assertActorPermission(actor, "posts:publish");
					}

					const merged: PostEditorInput = {
						slug: existing.slug,
						title: parsed.data.title ?? existing.title,
						titleEn: parsed.data.titleEn ?? existing.titleEn,
						description: parsed.data.description ?? existing.description,
						descriptionEn: parsed.data.descriptionEn ?? existing.descriptionEn,
						date: parsed.data.date ?? existing.date,
						tags:
							parsed.data.tags !== undefined
								? normalizeTags(parsed.data.tags)
								: existing.tags,
						coverImage: parsed.data.coverImage ?? existing.coverImage,
						coverPrompt: parsed.data.coverPrompt ?? existing.coverPrompt,
						visibility:
							parsed.data.visibility ?? existing.visibility ?? "public",
						status: targetStatus,
						content: parsed.data.content ?? existing.content,
					};
					const result = await publishPost(merged, { actor });
					return apiJson(result);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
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
