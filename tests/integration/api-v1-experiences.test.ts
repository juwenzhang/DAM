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

rstest.mock(
	"#/modules/experience/application/experience.service.server",
	() => ({
		createExperience: rstest.fn(),
		deleteExperience: rstest.fn(),
		getAdminExperiences: rstest.fn(),
		getPublicExperiences: rstest.fn(),
		reorderExperiences: rstest.fn(),
		updateExperience: rstest.fn(),
	}),
);

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { resolveApiKeyActor } from "#/modules/auth/infrastructure/api-keys.server";
import {
	createExperience,
	deleteExperience,
	getAdminExperiences,
	getPublicExperiences,
	reorderExperiences,
	updateExperience,
} from "#/modules/experience/application/experience.service.server";
import { Route as ExperienceListRoute } from "#/routes/api/v1/experiences";
import { Route as ExperienceIdRoute } from "#/routes/api/v1/experiences.$id";
import { Route as ExperienceReorderRoute } from "#/routes/api/v1/experiences.reorder";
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
const createExperienceMock = rstest.mocked(createExperience);
const deleteExperienceMock = rstest.mocked(deleteExperience);
const getAdminExperiencesMock = rstest.mocked(getAdminExperiences);
const getPublicExperiencesMock = rstest.mocked(getPublicExperiences);
const reorderExperiencesMock = rstest.mocked(reorderExperiences);
const updateExperienceMock = rstest.mocked(updateExperience);

const listHandlers = getRouteHandlers(ExperienceListRoute);
const idHandlers = getRouteHandlers(ExperienceIdRoute);
const reorderHandlers = getRouteHandlers(ExperienceReorderRoute);

const publicEntry = {
	id: "exp-1",
	category: "work",
	company: "Tencent",
	role: "Engineer",
	department: "",
	location: "Remote",
	startDate: "2026-01",
	endDate: null,
	summary: "",
	highlights: [],
	techStack: [],
	relatedProjectIds: [],
	links: [],
};

const adminView = {
	...publicEntry,
	visible: true,
	sortOrder: 0,
	createdAt: "2026-01-01T00:00:00.000Z",
	updatedAt: "2026-01-02T00:00:00.000Z",
};

function jsonRequest(url: string, method = "POST", body = "{}") {
	return new Request(url, {
		method,
		headers: { "content-type": "application/json" },
		body,
	});
}

describe("/api/v1/experiences", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		getPublicExperiencesMock.mockResolvedValue([publicEntry] as never);
		getAdminExperiencesMock.mockResolvedValue([adminView] as never);
		createExperienceMock.mockResolvedValue(adminView as never);
		updateExperienceMock.mockResolvedValue(adminView as never);
		deleteExperienceMock.mockResolvedValue(true);
		reorderExperiencesMock.mockResolvedValue(true);
	});

	test("GET returns public experiences with public cache headers", async () => {
		const response = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/experiences"),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
		);
		expect(await readJson(response)).toMatchObject({
			data: { items: [publicEntry], total: 1 },
		});
		expect(getPublicExperiencesMock).toHaveBeenCalledTimes(1);
		expect(getAdminExperiencesMock).not.toHaveBeenCalled();
	});

	test("GET enforces API key scope and private cache for authenticated callers", async () => {
		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["posts:read"]));
		const denied = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/experiences", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: experiences:read",
		});

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["experiences:read"]),
		);
		const ok = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/experiences", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(ok.status).toBe(200);
		expect(ok.headers.get("Cache-Control")).toBe("private, no-store");
		expect(ok.headers.get("Vary")).toBe("Cookie, Authorization");
	});

	test("GET admin=true requires auth and primary owner access", async () => {
		const anonymous = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/experiences?admin=true"),
		});
		expect(anonymous.status).toBe(401);
		expect(getAdminExperiencesMock).not.toHaveBeenCalled();

		getRequestActorMock.mockResolvedValue(standardViewer);
		getAdminExperiencesMock.mockRejectedValueOnce(
			new ActorForbiddenError("仅站点主所有者可查看经历后台"),
		);
		const forbidden = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/experiences?admin=1"),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
		});

		getRequestActorMock.mockResolvedValue(ownerActor);
		const ok = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/experiences?admin=true"),
		});
		expect(ok.status).toBe(200);
		expect(ok.headers.get("Cache-Control")).toBe("private, no-store");
		expect(await readJson(ok)).toMatchObject({
			data: { items: [adminView], total: 1 },
		});
		expect(getAdminExperiencesMock).toHaveBeenCalledWith(ownerActor);
	});

	test("POST validates auth, scope, JSON and creates an experience", async () => {
		const unauthenticated = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/experiences"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["experiences:read"]),
		);
		const denied = await listHandlers.POST({
			request: new Request("https://dam.test/api/v1/experiences", {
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
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidJson = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/experiences", "POST", "{"),
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		const invalidBody = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/experiences", "POST", "[]"),
		});
		expect(invalidBody.status).toBe(400);
		expect((await readJson(invalidBody)).error).toMatchObject({
			code: "invalid_body",
		});
		expect(createExperienceMock).not.toHaveBeenCalled();

		const ok = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/experiences",
				"POST",
				JSON.stringify(publicEntry),
			),
		});
		expect(ok.status).toBe(201);
		expect(createExperienceMock).toHaveBeenCalledWith(publicEntry, ownerActor);
		expect(await readJson(ok)).toMatchObject({ data: { id: "exp-1" } });

		createExperienceMock.mockRejectedValueOnce(new ActorForbiddenError("no"));
		const forbidden = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/experiences"),
		});
		expect(forbidden.status).toBe(403);

		createExperienceMock.mockRejectedValueOnce(new Error("日期格式错误"));
		const failed = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/experiences"),
		});
		expect(failed.status).toBe(400);
		expect((await readJson(failed)).error).toMatchObject({
			code: "request_failed",
			message: "日期格式错误",
		});
	});

	test("PUT validates channel and updates or returns 404", async () => {
		const unauthenticated = await idHandlers.PUT({
			request: jsonRequest("https://dam.test/api/v1/experiences/exp-1", "PUT"),
			params: { id: "exp-1" },
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["experiences:read"]),
		);
		const denied = await idHandlers.PUT({
			request: new Request("https://dam.test/api/v1/experiences/exp-1", {
				method: "PUT",
				headers: {
					"content-type": "application/json",
					authorization: "Bearer dam_key_valid",
				},
				body: "{}",
			}),
			params: { id: "exp-1" },
		});
		expect(denied.status).toBe(403);

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidId = await idHandlers.PUT({
			request: jsonRequest("https://dam.test/api/v1/experiences/", "PUT"),
			params: { id: "  " },
		});
		expect(invalidId.status).toBe(400);
		expect((await readJson(invalidId)).error).toMatchObject({
			code: "invalid_id",
		});

		const invalidJson = await idHandlers.PUT({
			request: jsonRequest(
				"https://dam.test/api/v1/experiences/exp-1",
				"PUT",
				"{",
			),
			params: { id: "exp-1" },
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		const invalidBody = await idHandlers.PUT({
			request: jsonRequest(
				"https://dam.test/api/v1/experiences/exp-1",
				"PUT",
				JSON.stringify("x"),
			),
			params: { id: "exp-1" },
		});
		expect(invalidBody.status).toBe(400);
		expect((await readJson(invalidBody)).error).toMatchObject({
			code: "invalid_body",
		});

		const ok = await idHandlers.PUT({
			request: jsonRequest(
				"https://dam.test/api/v1/experiences/exp-1",
				"PUT",
				JSON.stringify(publicEntry),
			),
			params: { id: "exp-1" },
		});
		expect(ok.status).toBe(200);
		expect(updateExperienceMock).toHaveBeenCalledWith(
			"exp-1",
			publicEntry,
			ownerActor,
		);

		updateExperienceMock.mockRejectedValueOnce(new Error("经历不存在"));
		const missing = await idHandlers.PUT({
			request: jsonRequest(
				"https://dam.test/api/v1/experiences/missing",
				"PUT",
			),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "experience_not_found",
		});

		updateExperienceMock.mockRejectedValueOnce(new ActorForbiddenError("no"));
		const forbidden = await idHandlers.PUT({
			request: jsonRequest("https://dam.test/api/v1/experiences/exp-1", "PUT"),
			params: { id: "exp-1" },
		});
		expect(forbidden.status).toBe(403);
	});

	test("DELETE checks auth/scope/id and maps deletion result", async () => {
		const unauthenticated = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/experiences/exp-1", {
				method: "DELETE",
			}),
			params: { id: "exp-1" },
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["experiences:read"]),
		);
		const denied = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/experiences/exp-1", {
				method: "DELETE",
				headers: { authorization: "Bearer dam_key_valid" },
			}),
			params: { id: "exp-1" },
		});
		expect(denied.status).toBe(403);

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidId = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/experiences/", {
				method: "DELETE",
			}),
			params: { id: " " },
		});
		expect(invalidId.status).toBe(400);

		const ok = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/experiences/exp-1", {
				method: "DELETE",
			}),
			params: { id: "exp-1" },
		});
		expect(ok.status).toBe(200);
		expect(await readJson(ok)).toMatchObject({
			data: { id: "exp-1", deleted: true },
		});
		expect(deleteExperienceMock).toHaveBeenCalledWith("exp-1", ownerActor);

		deleteExperienceMock.mockResolvedValueOnce(false);
		const missing = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/experiences/missing", {
				method: "DELETE",
			}),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "experience_not_found",
		});

		deleteExperienceMock.mockRejectedValueOnce(new ActorForbiddenError("no"));
		const forbidden = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/experiences/exp-1", {
				method: "DELETE",
			}),
			params: { id: "exp-1" },
		});
		expect(forbidden.status).toBe(403);
	});

	test("reorder validates auth, scope, JSON, body and returns result", async () => {
		const unauthenticated = await reorderHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/experiences/reorder"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["experiences:read"]),
		);
		const denied = await reorderHandlers.POST({
			request: new Request("https://dam.test/api/v1/experiences/reorder", {
				method: "POST",
				headers: {
					"content-type": "application/json",
					authorization: "Bearer dam_key_valid",
				},
				body: "{}",
			}),
		});
		expect(denied.status).toBe(403);

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidJson = await reorderHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/experiences/reorder",
				"POST",
				"{",
			),
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		for (const body of [{}, { ids: [] }, { ids: [1, 2] }, { ids: [""] }]) {
			const invalid = await reorderHandlers.POST({
				request: jsonRequest(
					"https://dam.test/api/v1/experiences/reorder",
					"POST",
					JSON.stringify(body),
				),
			});
			expect(invalid.status).toBe(400);
			expect((await readJson(invalid)).error).toMatchObject({
				code: "invalid_body",
			});
		}
		expect(reorderExperiencesMock).not.toHaveBeenCalled();

		const ok = await reorderHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/experiences/reorder",
				"POST",
				JSON.stringify({ ids: ["exp-1", "exp-2"] }),
			),
		});
		expect(ok.status).toBe(200);
		expect(reorderExperiencesMock).toHaveBeenCalledWith(
			["exp-1", "exp-2"],
			ownerActor,
		);
		expect(await readJson(ok)).toMatchObject({ data: { reordered: true } });

		reorderExperiencesMock.mockRejectedValueOnce(new ActorForbiddenError("no"));
		const forbidden = await reorderHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/experiences/reorder",
				"POST",
				JSON.stringify({ ids: ["exp-1"] }),
			),
		});
		expect(forbidden.status).toBe(403);
	});
});
