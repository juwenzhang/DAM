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

rstest.mock("#/modules/auth/application/api-key.service.server", () => ({
	createApiKeyForActor: rstest.fn(),
	getApiKeyOverviewForActor: rstest.fn(),
	revokeApiKeyForActor: rstest.fn(),
	updateApiKeyForActor: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import {
	createApiKeyForActor,
	getApiKeyOverviewForActor,
	revokeApiKeyForActor,
	updateApiKeyForActor,
} from "#/modules/auth/application/api-key.service.server";
import { resolveApiKeyActor } from "#/modules/auth/infrastructure/api-keys.server";
import { Route as ApiKeyListRoute } from "#/routes/api/v1/api-keys";
import { Route as ApiKeyIdRoute } from "#/routes/api/v1/api-keys.$id";
import {
	emptyActor,
	getRouteHandlers,
	makeApiKeyActor,
	readJson,
	standardViewer,
} from "../helpers/api-v1-route";

const enforceApiRateLimitMock = rstest.mocked(enforceApiRateLimit);
const getRequestActorMock = rstest.mocked(getRequestActor);
const resolveApiKeyActorMock = rstest.mocked(resolveApiKeyActor);
const createApiKeyForActorMock = rstest.mocked(createApiKeyForActor);
const getApiKeyOverviewForActorMock = rstest.mocked(getApiKeyOverviewForActor);
const revokeApiKeyForActorMock = rstest.mocked(revokeApiKeyForActor);
const updateApiKeyForActorMock = rstest.mocked(updateApiKeyForActor);

const listHandlers = getRouteHandlers(ApiKeyListRoute);
const idHandlers = getRouteHandlers(ApiKeyIdRoute);

const overview = {
	signedIn: true,
	keys: [
		{
			id: "key-1",
			name: "CLI",
			keyPrefix: "dam_key_abcd1234",
			scopes: ["posts:read"],
			expiresAt: null,
			lastUsedAt: null,
			revokedAt: null,
			createdAt: "2026-01-01T00:00:00.000Z",
			status: "active",
		},
	],
	allowedScopes: ["posts:read", "api-keys:read", "api-keys:write"],
};

const created = {
	apiKey: overview.keys[0],
	token: "dam_key_abcdefghijklmnopqrstuvwxyz",
};

function jsonRequest(url: string, method = "POST", body = "{}") {
	return new Request(url, {
		method,
		headers: { "content-type": "application/json" },
		body,
	});
}

describe("/api/v1/api-keys", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		getApiKeyOverviewForActorMock.mockResolvedValue(overview as never);
		createApiKeyForActorMock.mockResolvedValue(created as never);
		revokeApiKeyForActorMock.mockResolvedValue(true);
		updateApiKeyForActorMock.mockResolvedValue(overview.keys[0] as never);
	});

	test("GET requires auth and scope, allows any signed-in viewer for cookie auth", async () => {
		const unauthenticated = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/api-keys"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor([]));
		const denied = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/api-keys", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: api-keys:read",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(standardViewer);
		const ok = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/api-keys"),
		});
		expect(ok.status).toBe(200);
		expect(ok.headers.get("Cache-Control")).toBe("private, no-store");
		expect(ok.headers.get("Vary")).toBe("Cookie, Authorization");
		expect(await readJson(ok)).toMatchObject({ data: overview });
		expect(getApiKeyOverviewForActorMock).toHaveBeenCalledWith(standardViewer);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["api-keys:read"]),
		);
		const withKey = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/api-keys", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(withKey.status).toBe(200);
	});

	test("POST validates auth, scope, JSON and schema", async () => {
		const unauthenticated = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/api-keys"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["api-keys:read"]),
		);
		const denied = await listHandlers.POST({
			request: new Request("https://dam.test/api/v1/api-keys", {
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
			message: "API key lacks scope: api-keys:write",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(standardViewer);
		const invalidJson = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/api-keys", "POST", "{"),
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		for (const body of [
			{},
			{ name: "", scopes: ["posts:read"], expiresInDays: 7 },
			{ name: "CLI", scopes: [], expiresInDays: 7 },
			{ name: "CLI", scopes: ["posts:read"], expiresInDays: 0 },
			{ name: "CLI", scopes: ["posts:read"], expiresInDays: 367 },
			{ name: "CLI", scopes: ["posts:read"], expiresInDays: 1.5 },
		]) {
			const invalid = await listHandlers.POST({
				request: jsonRequest(
					"https://dam.test/api/v1/api-keys",
					"POST",
					JSON.stringify(body),
				),
			});
			expect(invalid.status).toBe(400);
			expect((await readJson(invalid)).error).toMatchObject({
				code: "invalid_body",
			});
		}
		expect(createApiKeyForActorMock).not.toHaveBeenCalled();
	});

	test("POST creates API keys and maps service errors", async () => {
		getRequestActorMock.mockResolvedValue(standardViewer);
		const ok = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/api-keys",
				"POST",
				JSON.stringify({
					name: " CLI ",
					scopes: ["posts:read"],
					expiresInDays: 30,
				}),
			),
		});
		expect(ok.status).toBe(201);
		expect(createApiKeyForActorMock).toHaveBeenCalledWith(standardViewer, {
			name: "CLI",
			scopes: ["posts:read"],
			expiresInDays: 30,
		});
		expect(await readJson(ok)).toMatchObject({
			data: { token: created.token },
		});

		createApiKeyForActorMock.mockRejectedValueOnce(
			new ActorForbiddenError("当前账号无权授予：users:write"),
		);
		const forbidden = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/api-keys",
				"POST",
				JSON.stringify({
					name: "CLI",
					scopes: ["users:write"],
					expiresInDays: 30,
				}),
			),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
			message: "当前账号无权授予：users:write",
		});

		createApiKeyForActorMock.mockRejectedValueOnce(
			new Error("每个账号最多创建 20 个 API Key"),
		);
		const failed = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/api-keys",
				"POST",
				JSON.stringify({
					name: "CLI",
					scopes: ["posts:read"],
					expiresInDays: 30,
				}),
			),
		});
		expect(failed.status).toBe(400);
		expect((await readJson(failed)).error).toMatchObject({
			code: "request_failed",
		});
	});

	test("DELETE validates auth/scope/id and revokes API keys", async () => {
		const unauthenticated = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/api-keys/key-1", {
				method: "DELETE",
			}),
			params: { id: "key-1" },
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["api-keys:read"]),
		);
		const denied = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/api-keys/key-1", {
				method: "DELETE",
				headers: { authorization: "Bearer dam_key_valid" },
			}),
			params: { id: "key-1" },
		});
		expect(denied.status).toBe(403);

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(standardViewer);
		const invalidId = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/api-keys/", {
				method: "DELETE",
			}),
			params: { id: " " },
		});
		expect(invalidId.status).toBe(400);

		const ok = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/api-keys/key-1", {
				method: "DELETE",
			}),
			params: { id: "key-1" },
		});
		expect(ok.status).toBe(200);
		expect(revokeApiKeyForActorMock).toHaveBeenCalledWith(
			standardViewer,
			"key-1",
		);
		expect(await readJson(ok)).toMatchObject({
			data: { id: "key-1", revoked: true },
		});

		revokeApiKeyForActorMock.mockResolvedValueOnce(false);
		const missing = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/api-keys/missing", {
				method: "DELETE",
			}),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "api_key_not_found",
		});

		revokeApiKeyForActorMock.mockRejectedValueOnce(
			new ActorForbiddenError("no"),
		);
		const forbidden = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/api-keys/key-1", {
				method: "DELETE",
			}),
			params: { id: "key-1" },
		});
		expect(forbidden.status).toBe(403);
	});

	test("PATCH validates auth, scope, id, JSON and schema", async () => {
		const unauthenticated = await idHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/api-keys/key-1", "PATCH"),
			params: { id: "key-1" },
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["api-keys:read"]),
		);
		const denied = await idHandlers.PATCH({
			request: new Request("https://dam.test/api/v1/api-keys/key-1", {
				method: "PATCH",
				headers: {
					"content-type": "application/json",
					authorization: "Bearer dam_key_valid",
				},
				body: JSON.stringify({ name: "New" }),
			}),
			params: { id: "key-1" },
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: api-keys:write",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(standardViewer);
		const invalidId = await idHandlers.PATCH({
			request: jsonRequest("https://dam.test/api/v1/api-keys/", "PATCH"),
			params: { id: " " },
		});
		expect(invalidId.status).toBe(400);
		expect((await readJson(invalidId)).error).toMatchObject({
			code: "invalid_id",
		});

		const invalidJson = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/api-keys/key-1",
				"PATCH",
				"{",
			),
			params: { id: "key-1" },
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		for (const body of [
			{},
			{ name: "" },
			{ name: " " },
			{ name: "x".repeat(65) },
			{ scopes: [] },
			{ scopes: ["posts:read", "nope"] },
			{ name: 123 },
		]) {
			const invalid = await idHandlers.PATCH({
				request: jsonRequest(
					"https://dam.test/api/v1/api-keys/key-1",
					"PATCH",
					JSON.stringify(body),
				),
				params: { id: "key-1" },
			});
			expect(invalid.status).toBe(400);
			expect((await readJson(invalid)).error).toMatchObject({
				code: "invalid_body",
			});
		}
		expect(updateApiKeyForActorMock).not.toHaveBeenCalled();
	});

	test("PATCH updates API keys and maps service results/errors", async () => {
		getRequestActorMock.mockResolvedValue(standardViewer);
		const ok = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/api-keys/key-1",
				"PATCH",
				JSON.stringify({
					name: " Renamed ",
					scopes: ["posts:read"],
				}),
			),
			params: { id: " key-1 " },
		});
		expect(ok.status).toBe(200);
		expect(ok.headers.get("Cache-Control")).toBe("private, no-store");
		expect(ok.headers.get("Vary")).toBe("Cookie, Authorization");
		expect(updateApiKeyForActorMock).toHaveBeenCalledWith(
			standardViewer,
			"key-1",
			{ name: "Renamed", scopes: ["posts:read"] },
		);
		expect(await readJson(ok)).toMatchObject({
			data: { apiKey: overview.keys[0] },
		});

		updateApiKeyForActorMock.mockResolvedValueOnce(null);
		const missing = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/api-keys/missing",
				"PATCH",
				JSON.stringify({ name: "New" }),
			),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "api_key_not_found",
		});

		updateApiKeyForActorMock.mockRejectedValueOnce(
			new ActorForbiddenError("当前账号无权授予：users:write"),
		);
		const forbidden = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/api-keys/key-1",
				"PATCH",
				JSON.stringify({ scopes: ["users:write"] }),
			),
			params: { id: "key-1" },
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
			message: "当前账号无权授予：users:write",
		});

		updateApiKeyForActorMock.mockRejectedValueOnce(
			new Error("已撤销的 API Key 不可修改"),
		);
		const failed = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/api-keys/key-1",
				"PATCH",
				JSON.stringify({ name: "New" }),
			),
			params: { id: "key-1" },
		});
		expect(failed.status).toBe(400);
		expect((await readJson(failed)).error).toMatchObject({
			code: "request_failed",
			message: "已撤销的 API Key 不可修改",
		});
	});
});
