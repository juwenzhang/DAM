import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/http/api-rate-limit.server", () => ({
	enforceApiRateLimit: rstest.fn(),
}));

rstest.mock("#/modules/auth/application/actor.service.server", () => ({
	getRequestActor: rstest.fn(),
}));

rstest.mock("#/modules/auth/application/auth.service.server", () => ({
	isOwnerIdentity: rstest.fn(),
}));

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { SiteRole } from "@dam/server-kit/generated/prisma/client";
import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import {
	apiErrorFromUnknown,
	apiKeyAnyScopeError,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { isOwnerIdentity } from "#/modules/auth/application/auth.service.server";
import { hashApiKey } from "#/modules/auth/infrastructure/api-keys.server";
import {
	makeApiKeyActor,
	ownerActor,
	readJson,
	standardViewer,
} from "../helpers/api-v1-route";

const enforceApiRateLimitMock = rstest.mocked(enforceApiRateLimit);
const getRequestActorMock = rstest.mocked(getRequestActor);
const isOwnerIdentityMock = rstest.mocked(isOwnerIdentity);
const getPrismaMock = rstest.mocked(getPrisma);

interface PrismaMock {
	apiKey: {
		findUnique: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
	};
}

function createPrismaMock(): PrismaMock {
	const prisma: PrismaMock = {
		apiKey: {
			findUnique: rstest.fn(),
			update: rstest.fn(),
		},
	};
	prisma.apiKey.update.mockResolvedValue({});
	return prisma;
}

const VALID_TOKEN = `dam_key_${"a".repeat(32)}`;

function requestWithHeaders(headers: Record<string, string> = {}) {
	return new Request("https://dam.test/api/v1/me", { headers });
}

function apiKeyRecord(overrides: Record<string, unknown> = {}) {
	return {
		id: "key-1",
		keyHash: hashApiKey(VALID_TOKEN),
		revokedAt: null as Date | null,
		expiresAt: new Date(Date.now() + 60_000),
		scopes: ["posts:read"],
		user: {
			id: "user-1",
			githubId: "gh-1",
			githubLogin: "alice",
			email: "alice@example.com",
			name: "Alice",
			role: SiteRole.USER,
		},
		...overrides,
	};
}

describe("api-key actor resolution", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(standardViewer);
		isOwnerIdentityMock.mockReturnValue(false);
	});

	test("falls back to cookie actor when no API key header is present", async () => {
		const result = await resolveApiRequestActor(requestWithHeaders());
		expect(result).toEqual({ ok: true, actor: standardViewer });
		expect(getRequestActorMock).toHaveBeenCalledTimes(1);
		expect(prisma.apiKey.findUnique).not.toHaveBeenCalled();
	});

	test("returns the rate limit response before resolving any actor", async () => {
		const limited = new Response(
			JSON.stringify({ error: { code: "rate_limited" } }),
			{
				status: 429,
				headers: { "Retry-After": "30" },
			},
		);
		enforceApiRateLimitMock.mockResolvedValue(limited);

		const result = await resolveApiRequestActor(requestWithHeaders());
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.response).toBe(limited);
		expect(getRequestActorMock).not.toHaveBeenCalled();
	});

	test("rejects malformed or non-dam_key credentials with 401", async () => {
		const headerCases: Array<Record<string, string>> = [
			{ authorization: "Basic abc" },
			{ authorization: "Bearer plain-token" },
			{ "x-api-key": "not-a-key" },
		];
		for (const headers of headerCases) {
			const result = await resolveApiRequestActor(requestWithHeaders(headers));
			expect(result.ok).toBe(false);
			if (!result.ok) {
				expect(result.response.status).toBe(401);
				expect(result.response.headers.get("WWW-Authenticate")).toBe(
					'Bearer realm="dam-api"',
				);
				expect(result.response.headers.get("X-API-Version")).toBe("v1");
				expect(result.response.headers.get("Cache-Control")).toBe("no-store");
				const body = await readJson(result.response);
				expect(body).toMatchObject({
					error: { code: "invalid_api_key" },
				});
			}
		}
		expect(getRequestActorMock).not.toHaveBeenCalled();
		expect(prisma.apiKey.findUnique).not.toHaveBeenCalled();
	});

	test("resolves a valid Authorization Bearer API key into an api-key actor", async () => {
		prisma.apiKey.findUnique.mockResolvedValue(
			apiKeyRecord({
				scopes: ["posts:read", "bogus", "posts:write", "posts:read"],
			}),
		);

		const result = await resolveApiRequestActor(
			requestWithHeaders({ authorization: `Bearer ${VALID_TOKEN}` }),
		);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.actor).toEqual({
				kind: "api-key",
				userId: "user-1",
				identityId: "gh-1",
				login: "alice",
				email: "alice@example.com",
				name: "Alice",
				isOwner: false,
				isPrimaryOwner: false,
				permissions: ["posts:read", "posts:write"],
				tokenId: "key-1",
			});
		}
		expect(prisma.apiKey.findUnique).toHaveBeenCalledWith({
			where: { keyHash: hashApiKey(VALID_TOKEN) },
			include: { user: true },
		});
		expect(prisma.apiKey.update).toHaveBeenCalledWith({
			where: { id: "key-1" },
			data: { lastUsedAt: expect.any(Date) },
		});
	});

	test("supports X-API-Key and derives owner flags from role or identity", async () => {
		isOwnerIdentityMock.mockReturnValue(true);
		prisma.apiKey.findUnique.mockResolvedValue(
			apiKeyRecord({ scopes: ["posts:read"] }),
		);

		const result = await resolveApiRequestActor(
			requestWithHeaders({ "x-api-key": VALID_TOKEN }),
		);

		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.actor.isOwner).toBe(true);
			expect(result.actor.isPrimaryOwner).toBe(true);
			expect(result.actor.permissions).toEqual(["posts:read"]);
		}

		isOwnerIdentityMock.mockReturnValue(false);
		prisma.apiKey.findUnique.mockResolvedValue(
			apiKeyRecord({
				user: {
					id: "owner-2",
					githubId: "gh-owner",
					githubLogin: "someone",
					email: null,
					name: "Someone",
					role: SiteRole.OWNER,
				},
			}),
		);
		const ownerKey = await resolveApiRequestActor(
			requestWithHeaders({ "x-api-key": VALID_TOKEN }),
		);
		expect(ownerKey.ok).toBe(true);
		if (ownerKey.ok) {
			expect(ownerKey.actor.isOwner).toBe(true);
			expect(ownerKey.actor.isPrimaryOwner).toBe(false);
		}
	});

	test("rejects revoked, expired, missing and malformed keys", async () => {
		prisma.apiKey.findUnique.mockResolvedValueOnce(
			apiKeyRecord({ revokedAt: new Date() }),
		);
		prisma.apiKey.findUnique.mockResolvedValueOnce(
			apiKeyRecord({ expiresAt: new Date(Date.now() - 1_000) }),
		);
		prisma.apiKey.findUnique.mockResolvedValueOnce(null);

		for (let index = 0; index < 3; index += 1) {
			const result = await resolveApiRequestActor(
				requestWithHeaders({ authorization: `Bearer ${VALID_TOKEN}` }),
			);
			expect(result.ok).toBe(false);
			if (!result.ok) expect(result.response.status).toBe(401);
		}

		const malformed = await resolveApiRequestActor(
			requestWithHeaders({ authorization: "Bearer dam_key_short" }),
		);
		expect(malformed.ok).toBe(false);
		if (!malformed.ok) expect(malformed.response.status).toBe(401);
	});

	test("treats empty key headers as invalid credentials", async () => {
		const result = await resolveApiRequestActor(
			requestWithHeaders({ authorization: "Bearer   " }),
		);
		expect(result.ok).toBe(false);
		if (!result.ok) expect(result.response.status).toBe(401);
	});
});

describe("api key scope helpers", () => {
	test("cookie actors are not restricted by API key scopes", () => {
		expect(apiKeyScopeError(standardViewer, "posts:read")).toBeNull();
		expect(apiKeyAnyScopeError(ownerActor, ["posts:read"])).toBeNull();
	});

	test("api-key actors require exact or wildcard scopes", async () => {
		const reader = makeApiKeyActor(["posts:read"]);

		expect(apiKeyScopeError(reader, "posts:read")).toBeNull();
		const denied = apiKeyScopeError(reader, "posts:write");
		expect(denied?.status).toBe(403);
		if (denied) {
			expect((await readJson(denied)).error).toMatchObject({
				code: "insufficient_scope",
				message: "API key lacks scope: posts:write",
			});
		}
		expect(
			apiKeyAnyScopeError(reader, ["posts:read_own", "posts:read"]),
		).toBeNull();
		const anyDenied = apiKeyAnyScopeError(reader, [
			"posts:read_own",
			"posts:read_draft",
		]);
		expect(anyDenied?.status).toBe(403);
		expect(apiKeyScopeError(makeApiKeyActor(["*"]), "posts:delete")).toBeNull();
		expect(
			apiKeyAnyScopeError(makeApiKeyActor(["*"]), ["posts:delete"]),
		).toBeNull();
	});

	test("maps unknown errors to stable API responses", async () => {
		const forbidden = apiErrorFromUnknown(new ActorForbiddenError("no access"));
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
			message: "no access",
		});

		const badRequest = apiErrorFromUnknown(new Error("bad input"));
		expect(badRequest.status).toBe(400);
		expect((await readJson(badRequest)).error).toMatchObject({
			code: "request_failed",
			message: "bad input",
		});

		const internal = apiErrorFromUnknown("unexpected");
		expect(internal.status).toBe(500);
		expect((await readJson(internal)).error).toMatchObject({
			code: "internal_error",
		});
	});
});
