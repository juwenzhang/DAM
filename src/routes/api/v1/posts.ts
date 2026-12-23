import { createFileRoute } from "@tanstack/react-router";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { searchBlogPostsForActor } from "#/modules/blog/application/post-query.service.server";
import type { PublicPostMeta } from "#/modules/blog/contracts/api";
import {
	apiError,
	apiJson,
	parseIntQuery,
} from "#/server/http/api-response.server";

export const Route = createFileRoute("/api/v1/posts")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const url = new URL(request.url);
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

				const actor = await getRequestActor();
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
					{
						cacheControl:
							"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
						headers: { Vary: "Cookie" },
					},
				);
			},
		},
	},
});
