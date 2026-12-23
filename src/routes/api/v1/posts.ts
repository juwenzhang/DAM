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
import { searchBlogPostsForActor } from "#/modules/blog/application/post-query.service.server";
import {
	assertCanSavePost,
	listPostsForUser,
	publishPost,
} from "#/modules/blog/application/publish.service.server";
import {
	type PublicPostMeta,
	postApiInputSchema,
} from "#/modules/blog/contracts/api";
import {
	apiError,
	apiJson,
	parseIntQuery,
} from "#/server/http/api-response.server";

export const Route = createFileRoute("/api/v1/posts")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				const url = new URL(request.url);
				const mine = url.searchParams.get("mine");
				if (mine === "true" || mine === "1") {
					if (!isSignedInActor(actor)) {
						return apiError(401, "unauthorized", "Authentication required");
					}
					const scopeError = apiKeyScopeError(actor, "posts:read_own");
					if (scopeError) return scopeError;
					try {
						const posts = await listPostsForUser(actor);
						return apiJson(
							{ items: posts, total: posts.length },
							{
								cacheControl: "private, no-store",
								headers: { Vary: "Cookie, Authorization" },
							},
						);
					} catch (error) {
						return apiErrorFromUnknown(error);
					}
				}

				const scopeError = apiKeyScopeError(actor, "posts:read");
				if (scopeError) return scopeError;
				const limit = parseIntQuery(url.searchParams, "limit", {
					defaultValue: 20,
					min: 1,
					max: 100,
				});
				if (!limit.ok) {
					return apiError(400, "invalid_query", limit.message);
				}
				const offset = parseIntQuery(url.searchParams, "offset", {
					defaultValue: 0,
					min: 0,
					max: 10_000,
				});
				if (!offset.ok) {
					return apiError(400, "invalid_query", offset.message);
				}

				const q = url.searchParams.get("q")?.trim().slice(0, 80) ?? "";
				const tag = url.searchParams.get("tag")?.trim().slice(0, 80) ?? "";
				const collaborator =
					url.searchParams.get("collaborator")?.trim().slice(0, 80) ?? "";

				const result = await searchBlogPostsForActor(
					{
						q,
						tag,
						collaborator,
						limit: limit.value,
						offset: offset.value,
					},
					actor,
				);
				const items: PublicPostMeta[] = result.posts.map(
					({ filePath: _filePath, ...rest }) => rest,
				);

				return apiJson(
					{
						items,
						pagination: {
							total: result.total,
							totalPublished: result.totalPublished,
							limit: limit.value,
							offset: offset.value,
							hasMore: offset.value + items.length < result.total,
						},
						filters: {
							tags: result.tags,
							collaborators: result.collaborators,
						},
						query: result.query,
						hotTerms: result.hotTerms,
					},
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
			},

			POST: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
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
				const parsed = postApiInputSchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}
				if (parsed.data.status === "published") {
					const publishScopeError = apiKeyScopeError(actor, "posts:publish");
					if (publishScopeError) return publishScopeError;
				}

				try {
					assertActorPermission(actor, "posts:write");
					if (parsed.data.status === "published") {
						assertActorPermission(actor, "posts:publish");
					}
					await assertCanSavePost(actor, parsed.data.slug);
					const result = await publishPost(parsed.data, { actor });
					return apiJson(result);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
