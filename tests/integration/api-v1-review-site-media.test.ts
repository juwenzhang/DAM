import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("#/server/http/api-rate-limit.server", () => ({
	enforceApiRateLimit: rstest.fn(),
}));

rstest.mock("#/modules/auth/application/actor.service.server", () => ({
	getRequestActor: rstest.fn(),
}));

rstest.mock("#/modules/auth/infrastructure/api-keys.server", () => ({
	API_KEY_PREFIX: "dam_key_",
	resolveApiKeyActor: rstest.fn(),
}));

rstest.mock("#/modules/blog/application/publish.service.server", () => ({
	getEditablePost: rstest.fn(),
}));

rstest.mock("#/modules/blog/application/review.service.server", () => ({
	listPendingReviews: rstest.fn(),
	reviewPost: rstest.fn(),
	submitPostForReview: rstest.fn(),
}));

rstest.mock("#/modules/site/application/site-content.service.server", () => ({
	getSiteAbout: rstest.fn(),
	getSiteProfile: rstest.fn(),
	updateSiteAbout: rstest.fn(),
	updateSiteProfile: rstest.fn(),
}));

rstest.mock("#/modules/media/application/media.service.server", () => ({
	MEDIA_UPLOAD_MAX_BYTES: 8,
	uploadMediaForActor: rstest.fn(),
}));

import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { ActorForbiddenError } from "#/modules/auth/contracts/actor";
import { resolveApiKeyActor } from "#/modules/auth/infrastructure/api-keys.server";
import { getEditablePost } from "#/modules/blog/application/publish.service.server";
import {
	listPendingReviews,
	reviewPost,
	submitPostForReview,
} from "#/modules/blog/application/review.service.server";
import { uploadMediaForActor } from "#/modules/media/application/media.service.server";
import {
	getSiteAbout,
	getSiteProfile,
	updateSiteAbout,
	updateSiteProfile,
} from "#/modules/site/application/site-content.service.server";
import { Route as MediaRoute } from "#/routes/api/v1/media";
import { Route as ReviewsRoute } from "#/routes/api/v1/reviews";
import { Route as SiteRoute } from "#/routes/api/v1/site";
import { enforceApiRateLimit } from "#/server/http/api-rate-limit.server";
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
const getEditablePostMock = rstest.mocked(getEditablePost);
const listPendingReviewsMock = rstest.mocked(listPendingReviews);
const reviewPostMock = rstest.mocked(reviewPost);
const submitPostForReviewMock = rstest.mocked(submitPostForReview);
const getSiteAboutMock = rstest.mocked(getSiteAbout);
const getSiteProfileMock = rstest.mocked(getSiteProfile);
const updateSiteAboutMock = rstest.mocked(updateSiteAbout);
const updateSiteProfileMock = rstest.mocked(updateSiteProfile);
const uploadMediaForActorMock = rstest.mocked(uploadMediaForActor);

const reviewHandlers = getRouteHandlers(ReviewsRoute);
const siteHandlers = getRouteHandlers(SiteRoute);
const mediaHandlers = getRouteHandlers(MediaRoute);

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

function mediaForm(options: {
	file?: { bytes: BlobPart; name?: string } | null;
	fields?: Record<string, string>;
}) {
	const form = new FormData();
	if (options.file !== null) {
		const file = options.file ?? { bytes: "hello", name: "shot.png" };
		form.append(
			"file",
			new File([file.bytes], file.name ?? "shot.png", {
				type: "image/png",
			}),
		);
	}
	for (const [key, value] of Object.entries(options.fields ?? {})) {
		form.append(key, value);
	}
	return form;
}

describe("/api/v1/reviews", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		getEditablePostMock.mockResolvedValue({
			slug: "pending-post",
			title: "Pending Post",
		} as never);
		listPendingReviewsMock.mockResolvedValue([
			{ slug: "pending-post", title: "Pending Post" },
		] as never);
		submitPostForReviewMock.mockResolvedValue({
			slug: "pending-post",
			status: "pending_review",
			version: "v1",
			submittedAt: "2026-01-01T00:00:00.000Z",
			notificationCreated: true,
		});
		reviewPostMock.mockResolvedValue({
			slug: "pending-post",
			action: "approve",
			status: "published",
			visibility: "public",
			version: "v2",
			url: "/blog/pending-post",
		});
	});

	test("GET requires auth, review permission and scope", async () => {
		const unauthenticated = await reviewHandlers.GET({
			request: new Request("https://dam.test/api/v1/reviews"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:write"]));
		const denied = await reviewHandlers.GET({
			request: new Request("https://dam.test/api/v1/reviews", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: posts:review",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(standardViewer);
		const forbidden = await reviewHandlers.GET({
			request: new Request("https://dam.test/api/v1/reviews"),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
		});
		expect(listPendingReviewsMock).not.toHaveBeenCalled();
	});

	test("GET lists pending reviews for owners", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const response = await reviewHandlers.GET({
			request: new Request("https://dam.test/api/v1/reviews"),
		});
		expect(response.status).toBe(200);
		expect(await readJson(response)).toMatchObject({
			data: {
				items: [{ slug: "pending-post", title: "Pending Post" }],
				total: 1,
			},
		});
		expect(listPendingReviewsMock).toHaveBeenCalledWith(ownerActor);
	});

	test("POST validates auth, JSON body and schema", async () => {
		const unauthenticated = await reviewHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/reviews", { body: "{}" }),
		});
		expect(unauthenticated.status).toBe(401);

		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidJson = await reviewHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/reviews", { body: "{" }),
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		const invalidBody = await reviewHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/reviews", {
				body: JSON.stringify({ slug: "Bad Slug", action: "approve" }),
			}),
		});
		expect(invalidBody.status).toBe(400);
		expect((await readJson(invalidBody)).error).toMatchObject({
			code: "invalid_body",
		});
	});

	test("POST submit requires posts:write scope and existing post", async () => {
		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:review"]));
		const denied = await reviewHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/reviews", {
				headers: { authorization: "Bearer dam_key_valid" },
				body: JSON.stringify({ slug: "pending-post", action: "submit" }),
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: posts:write",
		});

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:write"]));
		getEditablePostMock.mockResolvedValueOnce(null);
		const missing = await reviewHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/reviews", {
				headers: { authorization: "Bearer dam_key_valid" },
				body: JSON.stringify({ slug: "missing-post", action: "submit" }),
			}),
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "post_not_found",
		});

		const ok = await reviewHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/reviews", {
				headers: { authorization: "Bearer dam_key_valid" },
				body: JSON.stringify({
					slug: "pending-post",
					action: "submit",
					note: "  ready  ",
				}),
			}),
		});
		expect(ok.status).toBe(200);
		expect(submitPostForReviewMock).toHaveBeenCalledWith({
			slug: "pending-post",
			actor: makeApiKeyActor(["posts:write"]),
			note: "ready",
		});
	});

	test("POST approve/reject requires posts:review and maps errors", async () => {
		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:write"]));
		const denied = await reviewHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/reviews", {
				headers: { authorization: "Bearer dam_key_valid" },
				body: JSON.stringify({ slug: "pending-post", action: "approve" }),
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: posts:review",
		});

		getRequestActorMock.mockResolvedValue(ownerActor);
		const ok = await reviewHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/reviews", {
				body: JSON.stringify({
					slug: "pending-post",
					action: "approve",
					note: "LGTM",
				}),
			}),
		});
		expect(ok.status).toBe(200);
		expect(reviewPostMock).toHaveBeenCalledWith({
			slug: "pending-post",
			actor: ownerActor,
			action: "approve",
			note: "LGTM",
		});

		reviewPostMock.mockRejectedValueOnce(new ActorForbiddenError("not yours"));
		const forbidden = await reviewHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/reviews", {
				body: JSON.stringify({ slug: "pending-post", action: "reject" }),
			}),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
			message: "not yours",
		});
	});
});

describe("/api/v1/site", () => {
	const profile = { name: "luhanxin", handle: "luhanxin" };
	const about = { sub: { zh: "你好", en: "Hi" } };

	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		getSiteProfileMock.mockResolvedValue(profile as never);
		getSiteAboutMock.mockResolvedValue(about as never);
		updateSiteProfileMock.mockResolvedValue(profile as never);
		updateSiteAboutMock.mockResolvedValue(about as never);
	});

	test("GET returns public payload with cache headers for anonymous callers", async () => {
		const response = await siteHandlers.GET({
			request: new Request("https://dam.test/api/v1/site"),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
		);
		expect(await readJson(response)).toMatchObject({
			data: { profile, about },
		});
	});

	test("GET uses private cache headers for authenticated callers and checks scope", async () => {
		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["projects:read"]),
		);
		const denied = await siteHandlers.GET({
			request: new Request("https://dam.test/api/v1/site", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: site:read",
		});

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["site:read"]));
		const ok = await siteHandlers.GET({
			request: new Request("https://dam.test/api/v1/site", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(ok.status).toBe(200);
		expect(ok.headers.get("Cache-Control")).toBe("private, no-store");
		expect(ok.headers.get("Vary")).toBe("Cookie, Authorization");
	});

	test("PATCH requires auth, valid JSON and at least one section", async () => {
		const unauthenticated = await siteHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/site", {
				method: "PATCH",
				body: JSON.stringify({ profile }),
			}),
		});
		expect(unauthenticated.status).toBe(401);

		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidJson = await siteHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/site", {
				method: "PATCH",
				body: "{",
			}),
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		for (const body of ["[]", "{}", "123"]) {
			const invalidBody = await siteHandlers.PATCH({
				request: jsonRequest("https://dam.test/api/v1/site", {
					method: "PATCH",
					body,
				}),
			});
			expect(invalidBody.status).toBe(400);
			expect((await readJson(invalidBody)).error).toMatchObject({
				code: "invalid_body",
			});
		}
	});

	test("PATCH enforces site:write scope and maps forbidden errors", async () => {
		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["site:read"]));
		const denied = await siteHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/site", {
				method: "PATCH",
				headers: { authorization: "Bearer dam_key_valid" },
				body: JSON.stringify({ profile }),
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: site:write",
		});

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["site:write"]));
		updateSiteProfileMock.mockRejectedValueOnce(
			new ActorForbiddenError("仅站点主所有者可执行此操作"),
		);
		const forbidden = await siteHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/site", {
				method: "PATCH",
				headers: { authorization: "Bearer dam_key_valid" },
				body: JSON.stringify({ profile }),
			}),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
			message: "仅站点主所有者可执行此操作",
		});
	});

	test("PATCH updates requested sections and returns refreshed site content", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const profileOnly = await siteHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/site", {
				method: "PATCH",
				body: JSON.stringify({ profile: { ...profile, name: "New" } }),
			}),
		});
		expect(profileOnly.status).toBe(200);
		expect(updateSiteProfileMock).toHaveBeenCalledWith(
			{ ...profile, name: "New" },
			ownerActor,
		);
		expect(updateSiteAboutMock).not.toHaveBeenCalled();
		expect(await readJson(profileOnly)).toMatchObject({
			data: { profile, about },
		});

		updateSiteProfileMock.mockClear();
		const aboutOnly = await siteHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/site", {
				method: "PATCH",
				body: JSON.stringify({ about: { sub: { zh: "新", en: "New" } } }),
			}),
		});
		expect(aboutOnly.status).toBe(200);
		expect(updateSiteAboutMock).toHaveBeenCalledWith(
			{ sub: { zh: "新", en: "New" } },
			ownerActor,
		);
		expect(updateSiteProfileMock).not.toHaveBeenCalled();
	});
});

describe("/api/v1/media", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		uploadMediaForActorMock.mockResolvedValue({
			fileId: "file-1",
			filePath: "/dam-posts/cover.webp",
			url: "https://ik.imagekit.io/demo/dam-posts/cover.webp",
			name: "shot.png",
			mediaAssetId: "asset-1",
		});
	});

	test("POST requires auth and media:write scope", async () => {
		const unauthenticated = await mediaHandlers.POST({
			request: new Request("https://dam.test/api/v1/media", {
				method: "POST",
				body: mediaForm({ fields: { folder: "/dam-posts" } }),
			}),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:read"]));
		const denied = await mediaHandlers.POST({
			request: new Request("https://dam.test/api/v1/media", {
				method: "POST",
				headers: { authorization: "Bearer dam_key_valid" },
				body: mediaForm({ fields: { folder: "/dam-posts" } }),
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: media:write",
		});
		expect(uploadMediaForActorMock).not.toHaveBeenCalled();
	});

	test("POST rejects non-multipart bodies, missing file, oversized file and missing folder", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);

		const nonMultipart = await mediaHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/media", { body: "{}" }),
		});
		expect(nonMultipart.status).toBe(400);
		expect((await readJson(nonMultipart)).error).toMatchObject({
			code: "invalid_body",
			message: "Request body must be multipart/form-data",
		});

		const missingFile = await mediaHandlers.POST({
			request: new Request("https://dam.test/api/v1/media", {
				method: "POST",
				body: mediaForm({
					file: null,
					fields: { folder: "/dam-posts" },
				}),
			}),
		});
		expect(missingFile.status).toBe(400);
		expect((await readJson(missingFile)).error).toMatchObject({
			code: "invalid_body",
			message: "file is required",
		});

		const tooLarge = await mediaHandlers.POST({
			request: new Request("https://dam.test/api/v1/media", {
				method: "POST",
				body: mediaForm({
					file: { bytes: "0123456789", name: "big.png" },
					fields: { folder: "/dam-posts" },
				}),
			}),
		});
		expect(tooLarge.status).toBe(413);
		expect((await readJson(tooLarge)).error).toMatchObject({
			code: "file_too_large",
		});

		const missingFolder = await mediaHandlers.POST({
			request: new Request("https://dam.test/api/v1/media", {
				method: "POST",
				body: mediaForm({}),
			}),
		});
		expect(missingFolder.status).toBe(400);
		expect((await readJson(missingFolder)).error).toMatchObject({
			code: "invalid_body",
			message: "folder is required",
		});
		expect(uploadMediaForActorMock).not.toHaveBeenCalled();
	});

	test("POST uploads media with parsed tags, metadata and owner fields", async () => {
		getRequestActorMock.mockResolvedValue(standardViewer);
		const response = await mediaHandlers.POST({
			request: new Request("https://dam.test/api/v1/media", {
				method: "POST",
				body: mediaForm({
					file: { bytes: "img", name: "local.png" },
					fields: {
						folder: " /dam-posts ",
						tags: "cover, react ,, ",
						ownerType: "post",
						ownerId: "hello-world",
						kind: "cover",
						description: "  cover alt  ",
						fileName: "custom.png",
					},
				}),
			}),
		});
		expect(response.status).toBe(201);
		expect(await readJson(response)).toMatchObject({
			data: { fileId: "file-1", mediaAssetId: "asset-1" },
		});
		expect(uploadMediaForActorMock).toHaveBeenCalledWith(standardViewer, {
			file: expect.any(Buffer),
			fileName: "custom.png",
			folder: "/dam-posts",
			tags: ["cover", "react"],
			ownerType: "post",
			ownerId: "hello-world",
			kind: "cover",
			customMetadata: { description: "cover alt" },
		});
	});

	test("POST maps service failures to API errors", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		uploadMediaForActorMock.mockRejectedValueOnce(
			new ActorForbiddenError("forbidden upload"),
		);
		const forbidden = await mediaHandlers.POST({
			request: new Request("https://dam.test/api/v1/media", {
				method: "POST",
				body: mediaForm({ fields: { folder: "/dam-posts" } }),
			}),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
			message: "forbidden upload",
		});

		uploadMediaForActorMock.mockRejectedValueOnce(
			new Error("ImageKit disabled"),
		);
		const failed = await mediaHandlers.POST({
			request: new Request("https://dam.test/api/v1/media", {
				method: "POST",
				body: mediaForm({ fields: { folder: "/dam-posts" } }),
			}),
		});
		expect(failed.status).toBe(400);
		expect((await readJson(failed)).error).toMatchObject({
			code: "request_failed",
			message: "ImageKit disabled",
		});
	});
});
