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

rstest.mock("#/modules/blog/application/share.service.server", () => ({
	createPostShareLink: rstest.fn(),
	listShareTokensForAdmin: rstest.fn(),
	renewShareTokenById: rstest.fn(),
	revokeShareTokenById: rstest.fn(),
	deleteShareTokenById: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { resolveApiKeyActor } from "#/modules/auth/infrastructure/api-keys.server";
import {
	createPostShareLink,
	deleteShareTokenById,
	listShareTokensForAdmin,
	renewShareTokenById,
	revokeShareTokenById,
} from "#/modules/blog/application/share.service.server";
import { Route as ShareLinkListRoute } from "#/routes/api/v1/share-links";
import { Route as ShareLinkIdRoute } from "#/routes/api/v1/share-links.$id";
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
const createPostShareLinkMock = rstest.mocked(createPostShareLink);
const listShareTokensForAdminMock = rstest.mocked(listShareTokensForAdmin);
const renewShareTokenByIdMock = rstest.mocked(renewShareTokenById);
const revokeShareTokenByIdMock = rstest.mocked(revokeShareTokenById);
const deleteShareTokenByIdMock = rstest.mocked(deleteShareTokenById);

const listHandlers = getRouteHandlers(ShareLinkListRoute);
const idHandlers = getRouteHandlers(ShareLinkIdRoute);

const createdLink = {
	token: "a".repeat(32),
	path: `/share/${"a".repeat(32)}`,
	maxUses: 10,
	remainingUses: 10,
	expiresAt: "2026-12-20T00:00:00.000Z",
	sharerName: "luhanxin",
};

const adminLink = {
	id: "share-1",
	shortId: "share-1",
	postSlug: "hello-world",
	postTitle: "Hello World",
	postStatus: "published",
	postVisibility: "public",
	postAvailable: true,
	maxUses: 10,
	usedCount: 1,
	remainingUses: 9,
	expiresAt: "2026-12-20T00:00:00.000Z",
	revokedAt: null,
	lastUsedAt: null,
	createdAt: "2026-12-01T00:00:00.000Z",
	status: "active",
};

function jsonRequest(url: string, method = "POST", body = "{}") {
	return new Request(url, {
		method,
		headers: { "content-type": "application/json" },
		body,
	});
}

describe("/api/v1/share-links", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		createPostShareLinkMock.mockResolvedValue(createdLink as never);
		listShareTokensForAdminMock.mockResolvedValue([adminLink] as never);
		renewShareTokenByIdMock.mockResolvedValue(adminLink as never);
		revokeShareTokenByIdMock.mockResolvedValue(true);
		deleteShareTokenByIdMock.mockResolvedValue(true);
	});

	test("GET requires auth, scope and owner permission", async () => {
		const unauthenticated = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/share-links"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["share:write"]));
		const denied = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/share-links", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: share:read",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(standardViewer);
		listShareTokensForAdminMock.mockRejectedValueOnce(
			new ActorForbiddenError("仅站点所有者可查看分享令牌"),
		);
		const forbidden = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/share-links"),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
		});
	});

	test("GET lists share links for owner with private cache headers", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const response = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/share-links"),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("private, no-store");
		expect(response.headers.get("Vary")).toBe("Cookie, Authorization");
		expect(await readJson(response)).toMatchObject({
			data: { items: [adminLink], total: 1 },
		});
		expect(listShareTokensForAdminMock).toHaveBeenCalledWith(ownerActor);
	});

	test("POST validates auth, scope, JSON, schema and missing post", async () => {
		const unauthenticated = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/share-links"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["share:read"]));
		const denied = await listHandlers.POST({
			request: new Request("https://dam.test/api/v1/share-links", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					authorization: "Bearer dam_key_valid",
				},
				body: "{}",
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: share:write",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidJson = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/share-links", "POST", "{"),
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		for (const body of [
			{},
			{ slug: "Bad Slug" },
			{ slug: "hello-world", maxUses: 0 },
			{ slug: "hello-world", maxUses: 101 },
			{ slug: "hello-world", expiresInDays: 0 },
			{ slug: "hello-world", expiresInDays: 31 },
		]) {
			const invalid = await listHandlers.POST({
				request: jsonRequest(
					"https://dam.test/api/v1/share-links",
					"POST",
					JSON.stringify(body),
				),
			});
			expect(invalid.status).toBe(400);
			expect((await readJson(invalid)).error).toMatchObject({
				code: "invalid_body",
			});
		}
		expect(createPostShareLinkMock).not.toHaveBeenCalled();

		createPostShareLinkMock.mockRejectedValueOnce(
			new Error("文章不存在或尚未发布"),
		);
		const missing = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links",
				"POST",
				JSON.stringify({ slug: "missing-post" }),
			),
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "post_not_found",
		});

		const ok = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links",
				"POST",
				JSON.stringify({
					slug: " Hello-World ",
					maxUses: 3,
					expiresInDays: 14,
				}),
			),
		});
		expect(ok.status).toBe(201);
		expect(createPostShareLinkMock).toHaveBeenCalledWith(
			"hello-world",
			ownerActor,
			{ maxUses: 3, expiresInDays: 14 },
		);
		expect(await readJson(ok)).toMatchObject({
			data: { token: createdLink.token, remainingUses: 10 },
		});
	});

	test("PATCH validates auth, scope, id, JSON and schema", async () => {
		const unauthenticated = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links/share-1",
				"PATCH",
			),
			params: { id: "share-1" },
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["share:read"]));
		const denied = await idHandlers.PATCH({
			request: new Request("https://dam.test/api/v1/share-links/share-1", {
				method: "PATCH",
				headers: {
					"content-type": "application/json",
					authorization: "Bearer dam_key_valid",
				},
				body: "{}",
			}),
			params: { id: "share-1" },
		});
		expect(denied.status).toBe(403);

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidId = await idHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/share-links/", "PATCH"),
			params: { id: " " },
		});
		expect(invalidId.status).toBe(400);
		expect((await readJson(invalidId)).error).toMatchObject({
			code: "invalid_id",
		});

		const invalidJson = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links/share-1",
				"PATCH",
				"{",
			),
			params: { id: "share-1" },
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		for (const body of [
			{},
			{ action: "delete" },
			{ action: "renew", expiresInDays: 0 },
			{ action: "renew", resetUsedCount: "yes" },
		]) {
			const invalid = await idHandlers.PATCH({
				request: jsonRequest(
					"https://dam.test/api/v1/share-links/share-1",
					"PATCH",
					JSON.stringify(body),
				),
				params: { id: "share-1" },
			});
			expect(invalid.status).toBe(400);
			expect((await readJson(invalid)).error).toMatchObject({
				code: "invalid_body",
			});
		}
	});

	test("PATCH renews share links and handles missing/revoked/errors", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const renewed = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links/share-1",
				"PATCH",
				JSON.stringify({
					action: "renew",
					expiresInDays: 30,
					resetUsedCount: true,
				}),
			),
			params: { id: "share-1" },
		});
		expect(renewed.status).toBe(200);
		expect(renewShareTokenByIdMock).toHaveBeenCalledWith(
			"share-1",
			ownerActor,
			{
				expiresInDays: 30,
				resetUsedCount: true,
			},
		);
		expect(await readJson(renewed)).toMatchObject({
			data: { action: "renew", link: adminLink },
		});

		renewShareTokenByIdMock.mockResolvedValueOnce(null);
		const missing = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links/missing",
				"PATCH",
				JSON.stringify({ action: "renew" }),
			),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "share_link_not_found",
		});

		renewShareTokenByIdMock.mockRejectedValueOnce(
			new Error("已撤销的分享令牌不能续期"),
		);
		const invalid = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links/share-1",
				"PATCH",
				JSON.stringify({ action: "renew" }),
			),
			params: { id: "share-1" },
		});
		expect(invalid.status).toBe(400);
		expect((await readJson(invalid)).error).toMatchObject({
			code: "request_failed",
			message: "已撤销的分享令牌不能续期",
		});

		renewShareTokenByIdMock.mockRejectedValueOnce(
			new ActorForbiddenError("no"),
		);
		const forbidden = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links/share-1",
				"PATCH",
				JSON.stringify({ action: "renew" }),
			),
			params: { id: "share-1" },
		});
		expect(forbidden.status).toBe(403);
	});

	test("PATCH revokes share links and reports not found", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const ok = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links/share-1",
				"PATCH",
				JSON.stringify({ action: "revoke" }),
			),
			params: { id: "share-1" },
		});
		expect(ok.status).toBe(200);
		expect(revokeShareTokenByIdMock).toHaveBeenCalledWith(
			"share-1",
			ownerActor,
		);
		expect(await readJson(ok)).toMatchObject({
			data: { action: "revoke", id: "share-1", revoked: true },
		});

		revokeShareTokenByIdMock.mockResolvedValueOnce(false);
		const missing = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/share-links/share-1",
				"PATCH",
				JSON.stringify({ action: "revoke" }),
			),
			params: { id: "share-1" },
		});
		expect(missing.status).toBe(404);
	});

	test("DELETE validates auth/scope/id and deletes share links", async () => {
		const unauthenticated = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/share-links/share-1", {
				method: "DELETE",
			}),
			params: { id: "share-1" },
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["share:read"]));
		const denied = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/share-links/share-1", {
				method: "DELETE",
				headers: { authorization: "Bearer dam_key_valid" },
			}),
			params: { id: "share-1" },
		});
		expect(denied.status).toBe(403);

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidId = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/share-links/", {
				method: "DELETE",
			}),
			params: { id: "" },
		});
		expect(invalidId.status).toBe(400);

		const ok = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/share-links/share-1", {
				method: "DELETE",
			}),
			params: { id: "share-1" },
		});
		expect(ok.status).toBe(200);
		expect(deleteShareTokenByIdMock).toHaveBeenCalledWith(
			"share-1",
			ownerActor,
		);
		expect(await readJson(ok)).toMatchObject({
			data: { id: "share-1", deleted: true },
		});

		deleteShareTokenByIdMock.mockResolvedValueOnce(false);
		const missing = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/share-links/missing", {
				method: "DELETE",
			}),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
	});
});
