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

rstest.mock("#/modules/site/application/site-content.service.server", () => ({
	getSiteAbout: rstest.fn(),
	getSiteProfile: rstest.fn(),
	resetSiteAbout: rstest.fn(),
	resetSiteProfile: rstest.fn(),
}));

rstest.mock("#/modules/projects/application/project.service.server", () => ({
	deleteProject: rstest.fn(),
	getPublicProjectById: rstest.fn(),
	updateProject: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { resolveApiKeyActor } from "#/modules/auth/infrastructure/api-keys.server";
import { getPublicProjectById } from "#/modules/projects/application/project.service.server";
import {
	getSiteAbout,
	getSiteProfile,
	resetSiteAbout,
	resetSiteProfile,
} from "#/modules/site/application/site-content.service.server";
import { Route as ProjectIdRoute } from "#/routes/api/v1/projects.$id";
import { Route as SiteResetRoute } from "#/routes/api/v1/site.reset";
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
const getSiteAboutMock = rstest.mocked(getSiteAbout);
const getSiteProfileMock = rstest.mocked(getSiteProfile);
const resetSiteAboutMock = rstest.mocked(resetSiteAbout);
const resetSiteProfileMock = rstest.mocked(resetSiteProfile);
const getPublicProjectByIdMock = rstest.mocked(getPublicProjectById);

const siteResetHandlers = getRouteHandlers(SiteResetRoute);
const projectIdHandlers = getRouteHandlers(ProjectIdRoute);

const profile = { name: "luhanxin" };
const about = { sub: { zh: "你好", en: "Hi" } };
const project = {
	owner: "juwenzhang",
	repo: "DAM",
	title: "DAM",
	techStack: ["React"],
	star: { situation: "", task: "", action: "", result: "" },
};

function jsonRequest(url: string, method = "POST", body = "{}") {
	return new Request(url, {
		method,
		headers: { "content-type": "application/json" },
		body,
	});
}

describe("/api/v1/site/reset", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		getSiteProfileMock.mockResolvedValue(profile as never);
		getSiteAboutMock.mockResolvedValue(about as never);
		resetSiteProfileMock.mockResolvedValue(profile as never);
		resetSiteAboutMock.mockResolvedValue(about as never);
	});

	test("validates auth, scope, JSON and target schema", async () => {
		const unauthenticated = await siteResetHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/site/reset"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["site:read"]));
		const denied = await siteResetHandlers.POST({
			request: new Request("https://dam.test/api/v1/site/reset", {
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
			message: "API key lacks scope: site:write",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidJson = await siteResetHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/site/reset", "POST", "{"),
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		for (const body of [{}, { target: "all" }, { target: 1 }]) {
			const invalid = await siteResetHandlers.POST({
				request: jsonRequest(
					"https://dam.test/api/v1/site/reset",
					"POST",
					JSON.stringify(body),
				),
			});
			expect(invalid.status).toBe(400);
			expect((await readJson(invalid)).error).toMatchObject({
				code: "invalid_body",
			});
		}
		expect(resetSiteProfileMock).not.toHaveBeenCalled();
		expect(resetSiteAboutMock).not.toHaveBeenCalled();
	});

	test("resets profile or about and returns refreshed site content", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);

		const profileReset = await siteResetHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/site/reset",
				"POST",
				JSON.stringify({ target: "profile" }),
			),
		});
		expect(profileReset.status).toBe(200);
		expect(resetSiteProfileMock).toHaveBeenCalledWith(ownerActor);
		expect(resetSiteAboutMock).not.toHaveBeenCalled();
		expect(await readJson(profileReset)).toMatchObject({
			data: { target: "profile", profile, about },
		});

		const aboutReset = await siteResetHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/site/reset",
				"POST",
				JSON.stringify({ target: "about" }),
			),
		});
		expect(aboutReset.status).toBe(200);
		expect(resetSiteAboutMock).toHaveBeenCalledWith(ownerActor);
		expect(await readJson(aboutReset)).toMatchObject({
			data: { target: "about", profile, about },
		});
	});

	test("maps forbidden and unknown errors", async () => {
		getRequestActorMock.mockResolvedValue(standardViewer);
		resetSiteProfileMock.mockRejectedValueOnce(
			new ActorForbiddenError("仅站点主所有者可重置个人信息"),
		);
		const forbidden = await siteResetHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/site/reset",
				"POST",
				JSON.stringify({ target: "profile" }),
			),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
		});

		resetSiteProfileMock.mockRejectedValueOnce(new Error("db down"));
		const failed = await siteResetHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/site/reset",
				"POST",
				JSON.stringify({ target: "profile" }),
			),
		});
		expect(failed.status).toBe(400);
		expect((await readJson(failed)).error).toMatchObject({
			code: "request_failed",
			message: "db down",
		});
	});
});

describe("GET /api/v1/projects/{id}", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		getPublicProjectByIdMock.mockResolvedValue(project as never);
	});

	test("returns public project with public cache headers", async () => {
		const response = await projectIdHandlers.GET({
			request: new Request("https://dam.test/api/v1/projects/proj-1"),
			params: { id: "proj-1" },
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
		);
		expect(await readJson(response)).toMatchObject({ data: project });
		expect(getPublicProjectByIdMock).toHaveBeenCalledWith("proj-1");
	});

	test("returns 400 for blank id, 404 for missing and enforces scope", async () => {
		const blank = await projectIdHandlers.GET({
			request: new Request("https://dam.test/api/v1/projects/"),
			params: { id: " " },
		});
		expect(blank.status).toBe(400);
		expect((await readJson(blank)).error).toMatchObject({
			code: "invalid_id",
		});

		getPublicProjectByIdMock.mockResolvedValueOnce(null);
		const missing = await projectIdHandlers.GET({
			request: new Request("https://dam.test/api/v1/projects/missing"),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "project_not_found",
		});

		resolveApiKeyActorMock.mockResolvedValue(makeApiKeyActor(["site:read"]));
		const denied = await projectIdHandlers.GET({
			request: new Request("https://dam.test/api/v1/projects/proj-1", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
			params: { id: "proj-1" },
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
		});
	});

	test("uses private cache for authenticated callers and maps service errors", async () => {
		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["projects:read"]),
		);
		const ok = await projectIdHandlers.GET({
			request: new Request("https://dam.test/api/v1/projects/proj-1", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
			params: { id: "proj-1" },
		});
		expect(ok.status).toBe(200);
		expect(ok.headers.get("Cache-Control")).toBe("private, no-store");
		expect(ok.headers.get("Vary")).toBe("Cookie, Authorization");

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(standardViewer);
		getPublicProjectByIdMock.mockRejectedValueOnce(new Error("db down"));
		const failed = await projectIdHandlers.GET({
			request: new Request("https://dam.test/api/v1/projects/proj-1"),
			params: { id: "proj-1" },
		});
		expect(failed.status).toBe(400);
		expect((await readJson(failed)).error).toMatchObject({
			code: "request_failed",
			message: "db down",
		});
	});
});
