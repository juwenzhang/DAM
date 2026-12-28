import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/http/api-rate-limit.server", () => ({
	enforceApiRateLimit: rstest.fn(),
}));

rstest.mock("#/modules/auth/application/actor.service.server", () => ({
	getRequestActor: rstest.fn(),
}));

rstest.mock("#/modules/auth/infrastructure/api-keys.server", () => ({
	API_KEY_PREFIX: "dam_key_",
	resolveApiKeyActor: rstest.fn(),
}));

rstest.mock("#/modules/blog/application/post-query.service.server", () => ({
	searchBlogPostsForActor: rstest.fn(),
	findBlogPostForActor: rstest.fn(),
}));

rstest.mock("#/modules/blog/application/publish.service.server", () => ({
	assertCanSavePost: rstest.fn(),
	listPostsForUser: rstest.fn(),
	publishPost: rstest.fn(),
	deletePost: rstest.fn(),
	getEditablePost: rstest.fn(),
	getEditablePostForActor: rstest.fn(),
	normalizeTags: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { resolveApiKeyActor } from "#/modules/auth/infrastructure/api-keys.server";
import {
	findBlogPostForActor,
	searchBlogPostsForActor,
} from "#/modules/blog/application/post-query.service.server";
import {
	assertCanSavePost,
	deletePost,
	getEditablePost,
	getEditablePostForActor,
	listPostsForUser,
	normalizeTags,
	publishPost,
} from "#/modules/blog/application/publish.service.server";
import { Route as PostListRoute } from "#/routes/api/v1/posts";
import { Route as PostSlugRoute } from "#/routes/api/v1/posts.$slug";
import {
	emptyActor,
	getRouteHandlers,
	makeApiKeyActor,
	ownerActor,
	readJson,
	standardViewer,
} from "../helpers/api-v1-route";

const enforceApiRateLimitMock = rstest.mocked(enforceApiRateLimit);
const getRequestActorMock = rstest.mocked(getRequestActor);
const resolveApiKeyActorMock = rstest.mocked(resolveApiKeyActor);
const searchBlogPostsForActorMock = rstest.mocked(searchBlogPostsForActor);
const findBlogPostForActorMock = rstest.mocked(findBlogPostForActor);
const assertCanSavePostMock = rstest.mocked(assertCanSavePost);
const listPostsForUserMock = rstest.mocked(listPostsForUser);
const publishPostMock = rstest.mocked(publishPost);
const deletePostMock = rstest.mocked(deletePost);
const getEditablePostMock = rstest.mocked(getEditablePost);
const getEditablePostForActorMock = rstest.mocked(getEditablePostForActor);
const normalizeTagsMock = rstest.mocked(normalizeTags);

const listHandlers = getRouteHandlers(PostListRoute);
const slugHandlers = getRouteHandlers(PostSlugRoute);

function searchResult(overrides: Record<string, unknown> = {}) {
	return {
		posts: [
			{
				slug: "hello-world",
				title: "Hello World",
				description: "desc",
				date: "2026-01-01",
				tags: ["react"],
				coverImage: "https://ik.imagekit.io/demo/cover.webp",
				viewCount: 3,
				filePath: "/posts/hello-world.md",
			},
		],
		total: 1,
		totalPublished: 3,
		tags: ["react"],
		collaborators: ["luhanxin"],
		query: { q: "", tag: "", collaborator: "" },
		hotTerms: ["react"],
		...overrides,
	};
}

function jsonRequest(
	url: string,
	options: {
		method?: string;
		body?: string;
		headers?: Record<string, string>;
	} = {},
) {
	return new Request(url, {
		method: options.method ?? "POST",
		headers: {
			"content-type": "application/json",
			...(options.headers ?? {}),
		},
		body: options.body,
	});
}

const publishedPost = {
	slug: "hello-world",
	title: "Hello World",
	description: "desc",
	date: "2026-01-01",
	tags: ["react"],
	coverImage: "https://ik.imagekit.io/demo/cover.webp",
	html: "<p>full content here</p>",
	toc: [{ id: "intro", text: "Intro", level: 2 }],
	filePath: "/posts/hello-world.md",
};

const editablePost = {
	slug: "hello-world",
	title: "Hello World",
	description: "desc",
	date: "2026-01-01",
	tags: ["react"],
	coverImage: "https://ik.imagekit.io/demo/cover.webp",
	status: "published",
	visibility: "public",
	content: "updated content",
	authorUserId: "user-1",
};

describe("GET/POST /api/v1/posts", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		searchBlogPostsForActorMock.mockImplementation(
			async (input) =>
				({
					...searchResult(),
					query: {
						q: input.q,
						tag: input.tag,
						collaborator: input.collaborator,
					},
				}) as never,
		);
		listPostsForUserMock.mockResolvedValue([]);
		publishPostMock.mockResolvedValue({
			slug: "hello-world",
			status: "draft",
			visibility: "public",
			version: "draft-1",
			markdownPath: null,
			coverImagePath: null,
			coverImageUrl: "",
			url: "/blog/hello-world",
		});
		assertCanSavePostMock.mockResolvedValue({ existingAuthorUserId: null });
	});

	test("GET returns public list without filePath and sets cache headers", async () => {
		const response = await listHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/posts?q=%20React%20&tag=TS&collaborator=alice&limit=5&offset=2",
			),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
		);
		expect(response.headers.get("X-API-Version")).toBe("v1");
		const body = await readJson(response);
		expect(body).toMatchObject({
			data: {
				items: [{ slug: "hello-world", title: "Hello World" }],
				pagination: {
					total: 1,
					totalPublished: 3,
					limit: 5,
					offset: 2,
					hasMore: false,
				},
				query: { q: "React", tag: "TS", collaborator: "alice" },
			},
		});
		const items = (body.data as { items: Array<Record<string, unknown>> })
			.items;
		expect(items[0].filePath).toBeUndefined();
		expect(searchBlogPostsForActorMock).toHaveBeenCalledWith(
			{ q: "React", tag: "TS", collaborator: "alice", limit: 5, offset: 2 },
			emptyActor(),
		);
	});

	test("GET validates limit and offset query parameters", async () => {
		for (const query of [
			"limit=abc",
			"limit=0",
			"limit=101",
			"offset=-1",
			"offset=20000",
		]) {
			const response = await listHandlers.GET({
				request: new Request(`https://dam.test/api/v1/posts?${query}`),
			});
			expect(response.status).toBe(400);
			expect((await readJson(response)).error).toMatchObject({
				code: "invalid_query",
			});
		}
		expect(searchBlogPostsForActorMock).not.toHaveBeenCalled();
	});

	test("GET mine=true requires a signed-in actor and returns private cache headers", async () => {
		const anonymous = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/posts?mine=true"),
		});
		expect(anonymous.status).toBe(401);

		getRequestActorMock.mockResolvedValue(standardViewer);
		listPostsForUserMock.mockResolvedValue([
			{ slug: "my-draft", title: "My Draft", status: "draft" },
		] as never);

		const response = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/posts?mine=1"),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("private, no-store");
		expect(response.headers.get("Vary")).toBe("Cookie, Authorization");
		expect(await readJson(response)).toMatchObject({
			data: { items: [{ slug: "my-draft" }], total: 1 },
		});
		expect(listPostsForUserMock).toHaveBeenCalledWith(standardViewer);
	});

	test("GET enforces API key scopes", async () => {
		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["projects:read"]),
		);
		const response = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/posts", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(response.status).toBe(403);
		expect((await readJson(response)).error).toMatchObject({
			code: "insufficient_scope",
		});
		expect(searchBlogPostsForActorMock).not.toHaveBeenCalled();
	});

	test("GET forwards rate limit responses", async () => {
		enforceApiRateLimitMock.mockResolvedValue(
			new Response("limited", { status: 429 }),
		);
		const response = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/posts"),
		});
		expect(response.status).toBe(429);
	});

	test("POST requires authentication, JSON body and schema validation", async () => {
		const unauthenticated = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/posts", { body: "{}" }),
		});
		expect(unauthenticated.status).toBe(401);

		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidJson = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/posts", { body: "{" }),
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		const invalidBody = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/posts", {
				body: JSON.stringify({ slug: "Bad Slug", title: "x" }),
			}),
		});
		expect(invalidBody.status).toBe(400);
		expect((await readJson(invalidBody)).error).toMatchObject({
			code: "invalid_body",
		});
		expect(publishPostMock).not.toHaveBeenCalled();
	});

	test("POST creates a draft for a signed-in owner", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const response = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/posts", {
				body: JSON.stringify({
					slug: "hello-world",
					title: "Hello World",
					description: "desc",
					date: "2026-01-01",
					content: "hello",
				}),
			}),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("X-API-Version")).toBe("v1");
		expect(assertCanSavePostMock).toHaveBeenCalledWith(
			ownerActor,
			"hello-world",
		);
		expect(publishPostMock).toHaveBeenCalledWith(
			expect.objectContaining({
				slug: "hello-world",
				status: "draft",
				tags: [],
			}),
			{ actor: ownerActor },
		);
		const body = await readJson(response);
		expect(body).toMatchObject({
			data: { slug: "hello-world", status: "draft" },
		});
	});

	test("POST requires posts:publish scope for direct publishing via API key", async () => {
		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:write"]));
		const response = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/posts", {
				headers: { authorization: "Bearer dam_key_valid" },
				body: JSON.stringify({
					slug: "hello-world",
					title: "Hello World",
					description: "desc",
					date: "2026-01-01",
					content: "hello",
					status: "published",
				}),
			}),
		});
		expect(response.status).toBe(403);
		expect((await readJson(response)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: posts:publish",
		});
		expect(assertCanSavePostMock).not.toHaveBeenCalled();
	});

	test("POST maps forbidden and unknown errors", async () => {
		getRequestActorMock.mockResolvedValue(standardViewer);
		assertCanSavePostMock.mockRejectedValueOnce(
			new ActorForbiddenError("不能编辑别人的文章"),
		);
		const forbidden = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/posts", {
				body: JSON.stringify({
					slug: "hello-world",
					title: "Hello World",
					description: "desc",
					date: "2026-01-01",
					content: "hello",
				}),
			}),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
			message: "不能编辑别人的文章",
		});

		assertCanSavePostMock.mockResolvedValue({ existingAuthorUserId: null });
		publishPostMock.mockRejectedValueOnce(new Error("db error"));
		const failed = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/posts", {
				body: JSON.stringify({
					slug: "hello-world",
					title: "Hello World",
					description: "desc",
					date: "2026-01-01",
					content: "hello",
				}),
			}),
		});
		expect(failed.status).toBe(400);
		expect((await readJson(failed)).error).toMatchObject({
			code: "request_failed",
			message: "db error",
		});
	});
});

describe("GET/PATCH/DELETE /api/v1/posts/{slug}", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		findBlogPostForActorMock.mockResolvedValue(publishedPost as never);
		getEditablePostMock.mockResolvedValue(editablePost as never);
		getEditablePostForActorMock.mockResolvedValue(editablePost as never);
		assertCanSavePostMock.mockResolvedValue({ existingAuthorUserId: "user-1" });
		publishPostMock.mockResolvedValue({
			slug: "hello-world",
			status: "pending_review",
			visibility: "public",
			version: "pending-1",
			markdownPath: null,
			coverImagePath: null,
			coverImageUrl: "",
			url: "/blog/hello-world",
		});
		deletePostMock.mockResolvedValue({
			slug: "hello-world",
			deletedFiles: 2,
			warnings: [],
		});
		normalizeTagsMock.mockImplementation((value) =>
			Array.isArray(value)
				? value.map((tag) => String(tag).trim().toLowerCase()).filter(Boolean)
				: [],
		);
	});

	test("GET validates slug, scope and missing posts", async () => {
		const invalid = await slugHandlers.GET({
			request: new Request("https://dam.test/api/v1/posts/Bad_Slug"),
			params: { slug: "Bad_Slug" },
		});
		expect(invalid.status).toBe(400);
		expect((await readJson(invalid)).error).toMatchObject({
			code: "invalid_slug",
		});

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["projects:read"]),
		);
		const denied = await slugHandlers.GET({
			request: new Request("https://dam.test/api/v1/posts/hello-world", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
			params: { slug: "hello-world" },
		});
		expect(denied.status).toBe(403);

		getRequestActorMock.mockResolvedValue(ownerActor);
		findBlogPostForActorMock.mockResolvedValue(null);
		const missing = await slugHandlers.GET({
			request: new Request("https://dam.test/api/v1/posts/missing"),
			params: { slug: "missing" },
		});
		expect(missing.status).toBe(404);
	});

	test("GET returns preview for anonymous and full content for signed-in users", async () => {
		const anonymous = await slugHandlers.GET({
			request: new Request("https://dam.test/api/v1/posts/hello-world"),
			params: { slug: "hello-world" },
		});
		expect(anonymous.status).toBe(200);
		expect(anonymous.headers.get("Cache-Control")).toBe("private, no-store");
		expect(anonymous.headers.get("Vary")).toBe("Cookie, Authorization");
		const anonymousBody = await readJson(anonymous);
		expect(anonymousBody).toMatchObject({
			data: { slug: "hello-world", restricted: true },
		});
		const anonymousData = anonymousBody.data as Record<string, unknown>;
		expect(anonymousData.filePath).toBeUndefined();

		getRequestActorMock.mockResolvedValue(standardViewer);
		const signedIn = await slugHandlers.GET({
			request: new Request("https://dam.test/api/v1/posts/hello-world"),
			params: { slug: "hello-world" },
		});
		expect(await readJson(signedIn)).toMatchObject({
			data: {
				slug: "hello-world",
				html: "<p>full content here</p>",
				restricted: false,
			},
		});
	});

	test("GET source=true requires draft read scope and returns editable source", async () => {
		const anonymous = await slugHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/posts/hello-world?source=true",
			),
			params: { slug: "hello-world" },
		});
		expect(anonymous.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:read"]));
		const denied = await slugHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/posts/hello-world?source=1",
				{ headers: { authorization: "Bearer dam_key_valid" } },
			),
			params: { slug: "hello-world" },
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
		});

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["posts:read_own"]),
		);
		const ok = await slugHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/posts/hello-world?source=1",
				{ headers: { authorization: "Bearer dam_key_valid" } },
			),
			params: { slug: "hello-world" },
		});
		expect(ok.status).toBe(200);
		expect(await readJson(ok)).toMatchObject({
			data: { slug: "hello-world", content: "updated content" },
		});
		expect(getEditablePostForActorMock).toHaveBeenCalled();
	});

	test("PATCH validates authentication, slug, scope, JSON and schema", async () => {
		const unauthenticated = await slugHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/posts/hello-world", {
				method: "PATCH",
				body: JSON.stringify({ title: "New" }),
			}),
			params: { slug: "hello-world" },
		});
		expect(unauthenticated.status).toBe(401);

		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidSlug = await slugHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/posts/bad_slug", {
				method: "PATCH",
				body: JSON.stringify({ title: "New" }),
			}),
			params: { slug: "bad_slug" },
		});
		expect(invalidSlug.status).toBe(400);
		expect((await readJson(invalidSlug)).error).toMatchObject({
			code: "invalid_slug",
		});

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:read"]));
		const denied = await slugHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/posts/hello-world", {
				method: "PATCH",
				headers: { authorization: "Bearer dam_key_valid" },
				body: JSON.stringify({ title: "New" }),
			}),
			params: { slug: "hello-world" },
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: posts:write",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		const invalidJson = await slugHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/posts/hello-world", {
				method: "PATCH",
				body: "{",
			}),
			params: { slug: "hello-world" },
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		const emptyBody = await slugHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/posts/hello-world", {
				method: "PATCH",
				body: JSON.stringify({}),
			}),
			params: { slug: "hello-world" },
		});
		expect(emptyBody.status).toBe(400);
		expect((await readJson(emptyBody)).error).toMatchObject({
			code: "invalid_body",
			message: "at least one field is required",
		});
		expect(publishPostMock).not.toHaveBeenCalled();
	});

	test("PATCH returns 404 when the post does not exist", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		getEditablePostMock.mockResolvedValue(null);
		const response = await slugHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/posts/missing", {
				method: "PATCH",
				body: JSON.stringify({ title: "New" }),
			}),
			params: { slug: "missing" },
		});
		expect(response.status).toBe(404);
		expect((await readJson(response)).error).toMatchObject({
			code: "post_not_found",
		});
	});

	test("PATCH forces pending_review for non-managers editing a published post", async () => {
		getRequestActorMock.mockResolvedValue(standardViewer);
		const response = await slugHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/posts/hello-world", {
				method: "PATCH",
				body: JSON.stringify({
					title: "Updated Title",
					tags: [" React ", "TypeScript"],
				}),
			}),
			params: { slug: "hello-world" },
		});
		expect(response.status).toBe(200);
		expect(normalizeTagsMock).toHaveBeenCalledWith(["React", "TypeScript"]);
		expect(publishPostMock).toHaveBeenCalledWith(
			expect.objectContaining({
				slug: "hello-world",
				title: "Updated Title",
				tags: ["react", "typescript"],
				status: "pending_review",
			}),
			{ actor: standardViewer },
		);
	});

	test("PATCH rejects non-manager direct publish without posts:publish", async () => {
		getRequestActorMock.mockResolvedValue(standardViewer);
		const response = await slugHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/posts/hello-world", {
				method: "PATCH",
				body: JSON.stringify({ status: "published" }),
			}),
			params: { slug: "hello-world" },
		});
		expect(response.status).toBe(403);
		expect((await readJson(response)).error).toMatchObject({
			code: "forbidden",
		});
		expect(publishPostMock).not.toHaveBeenCalled();
	});

	test("PATCH allows owners to publish directly", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		publishPostMock.mockResolvedValue({
			slug: "hello-world",
			status: "published",
			visibility: "public",
			version: "v2",
			markdownPath: null,
			coverImagePath: null,
			coverImageUrl: "",
			url: "/blog/hello-world",
		});
		const response = await slugHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/posts/hello-world", {
				method: "PATCH",
				body: JSON.stringify({ status: "published", content: "new body" }),
			}),
			params: { slug: "hello-world" },
		});
		expect(response.status).toBe(200);
		expect(publishPostMock).toHaveBeenCalledWith(
			expect.objectContaining({
				status: "published",
				content: "new body",
			}),
			{ actor: ownerActor },
		);
	});

	test("DELETE checks auth, slug, scope and maps service results", async () => {
		const unauthenticated = await slugHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/posts/hello-world", {
				method: "DELETE",
			}),
			params: { slug: "hello-world" },
		});
		expect(unauthenticated.status).toBe(401);

		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalid = await slugHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/posts/bad_slug", {
				method: "DELETE",
			}),
			params: { slug: "bad_slug" },
		});
		expect(invalid.status).toBe(400);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:write"]));
		const denied = await slugHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/posts/hello-world", {
				method: "DELETE",
				headers: { authorization: "Bearer dam_key_valid" },
			}),
			params: { slug: "hello-world" },
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: posts:delete",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		const ok = await slugHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/posts/hello-world", {
				method: "DELETE",
			}),
			params: { slug: "hello-world" },
		});
		expect(ok.status).toBe(200);
		expect(await readJson(ok)).toMatchObject({
			data: { slug: "hello-world", deletedFiles: 2 },
		});

		deletePostMock.mockResolvedValueOnce(null);
		const missing = await slugHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/posts/missing", {
				method: "DELETE",
			}),
			params: { slug: "missing" },
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "post_not_found",
		});

		deletePostMock.mockRejectedValueOnce(new ActorForbiddenError("no"));
		const forbidden = await slugHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/posts/hello-world", {
				method: "DELETE",
			}),
			params: { slug: "hello-world" },
		});
		expect(forbidden.status).toBe(403);
	});
});
