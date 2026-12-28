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

rstest.mock("#/modules/github/web/functions", () => ({
	getGithubOverview: rstest.fn(),
	getProjectActivity: rstest.fn(),
	getProjectCode: rstest.fn(),
	getProjectCommit: rstest.fn(),
	getProjectCommits: rstest.fn(),
	getProjectReadme: rstest.fn(),
	getProjectRepos: rstest.fn(),
}));

import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { resolveApiKeyActor } from "#/modules/auth/infrastructure/api-keys.server";
import {
	getGithubOverview,
	getProjectActivity,
	getProjectCode,
	getProjectCommit,
	getProjectCommits,
	getProjectReadme,
	getProjectRepos,
} from "#/modules/github/web/functions";
import { Route as GithubLanguageStatsRoute } from "#/routes/api/v1/github.language-stats";
import { Route as GithubProjectsRoute } from "#/routes/api/v1/github.projects";
import { Route as GithubRepoRoute } from "#/routes/api/v1/github.repos.$owner.$repo";
import { Route as GithubActivityRoute } from "#/routes/api/v1/github.repos.$owner.$repo.activity";
import { Route as GithubCodeRoute } from "#/routes/api/v1/github.repos.$owner.$repo.code";
import { Route as GithubCommitsRoute } from "#/routes/api/v1/github.repos.$owner.$repo.commits";
import { Route as GithubCommitRoute } from "#/routes/api/v1/github.repos.$owner.$repo.commits.$sha";
import { Route as GithubReadmeRoute } from "#/routes/api/v1/github.repos.$owner.$repo.readme";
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
const getGithubOverviewMock = rstest.mocked(getGithubOverview);
const getProjectActivityMock = rstest.mocked(getProjectActivity);
const getProjectCodeMock = rstest.mocked(getProjectCode);
const getProjectCommitMock = rstest.mocked(getProjectCommit);
const getProjectCommitsMock = rstest.mocked(getProjectCommits);
const getProjectReadmeMock = rstest.mocked(getProjectReadme);
const getProjectReposMock = rstest.mocked(getProjectRepos);

const projectsHandlers = getRouteHandlers(GithubProjectsRoute);
const repoHandlers = getRouteHandlers(GithubRepoRoute);
const commitsHandlers = getRouteHandlers(GithubCommitsRoute);
const commitHandlers = getRouteHandlers(GithubCommitRoute);
const activityHandlers = getRouteHandlers(GithubActivityRoute);
const readmeHandlers = getRouteHandlers(GithubReadmeRoute);
const codeHandlers = getRouteHandlers(GithubCodeRoute);
const languageStatsHandlers = getRouteHandlers(GithubLanguageStatsRoute);

const repoEntry = {
	owner: "Luhanxin",
	repo: "Demo",
	fullName: "Luhanxin/Demo",
	title: "Demo",
	description: "A demo repo",
	detailMarkdown: "",
	detailMarkdownEn: "",
	url: "https://github.com/Luhanxin/Demo",
	homepage: null,
	language: "TypeScript",
	stars: 10,
	forks: 2,
	topics: [],
	createdAt: "2026-01-01T00:00:00.000Z",
	pushedAt: "2026-01-02T00:00:00.000Z",
	techStack: [],
	star: { situation: "", task: "", action: "", result: "" },
};

const params = { owner: "luhanxin", repo: "demo" };

describe("/api/v1/github", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		getProjectReposMock.mockResolvedValue([repoEntry] as never);
		getProjectCommitsMock.mockResolvedValue([
			{
				sha: "abc1234",
				shortSha: "abc1234",
				message: "init",
				authorName: "Alice",
				authorLogin: "alice",
				date: "2026-01-01T00:00:00.000Z",
				url: "https://github.com/Luhanxin/Demo/commit/abc1234",
			},
		] as never);
		getProjectCommitMock.mockResolvedValue({
			sha: "abc1234",
			shortSha: "abc1234",
			message: "init",
			authorName: "Alice",
			authorLogin: "alice",
			date: "2026-01-01T00:00:00.000Z",
			url: "https://github.com/Luhanxin/Demo/commit/abc1234",
			body: "",
			stats: { additions: 1, deletions: 0, total: 1 },
			files: [],
		} as never);
		getProjectActivityMock.mockResolvedValue([
			{ month: "2026-01", count: 3 },
		] as never);
		getProjectReadmeMock.mockResolvedValue({
			filename: "README.md",
			html: "<h1>Demo</h1>",
		} as never);
		getProjectCodeMock.mockResolvedValue({
			kind: "dir",
			path: "",
			items: [],
		} as never);
		getGithubOverviewMock.mockResolvedValue({
			totalRepos: 1,
			totalStars: 10,
			totalForks: 2,
			languages: [{ name: "TypeScript", bytes: 100, percent: 100 }],
			repos: [],
		} as never);
	});

	test("GET /projects returns portfolio repos with public cache headers for anonymous", async () => {
		const response = await projectsHandlers.GET({
			request: new Request("https://dam.test/api/v1/github/projects"),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe(
			"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
		);
		expect(await readJson(response)).toMatchObject({
			data: { items: [repoEntry], total: 1 },
		});
	});

	test("GET /projects passes through rate limit responses", async () => {
		enforceApiRateLimitMock.mockResolvedValueOnce(
			new Response(JSON.stringify({ error: { code: "rate_limited" } }), {
				status: 429,
			}),
		);
		const response = await projectsHandlers.GET({
			request: new Request("https://dam.test/api/v1/github/projects"),
		});
		expect(response.status).toBe(429);
		expect(getProjectReposMock).not.toHaveBeenCalled();
	});

	test("GET /projects requires github:read scope for API keys and allows signed-in viewers", async () => {
		resolveApiKeyActorMock.mockResolvedValueOnce(
			makeApiKeyActor(["projects:read"]),
		);
		const denied = await projectsHandlers.GET({
			request: new Request("https://dam.test/api/v1/github/projects", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(denied.status).toBe(403);
		expect(await readJson(denied)).toMatchObject({
			error: { code: "insufficient_scope" },
		});

		resolveApiKeyActorMock.mockResolvedValueOnce(
			makeApiKeyActor(["github:read"]),
		);
		const allowed = await projectsHandlers.GET({
			request: new Request("https://dam.test/api/v1/github/projects", {
				headers: { authorization: "Bearer dam_key_valid" },
			}),
		});
		expect(allowed.status).toBe(200);
		expect(allowed.headers.get("Cache-Control")).toBe("private, no-store");
		expect(allowed.headers.get("Vary")).toBe("Cookie, Authorization");

		getRequestActorMock.mockResolvedValueOnce(standardViewer);
		const viewer = await projectsHandlers.GET({
			request: new Request("https://dam.test/api/v1/github/projects"),
		});
		expect(viewer.status).toBe(200);
	});

	test("GET /repos validates owner and repo segments", async () => {
		const badOwner = await repoHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/bad_owner/demo",
			),
			params: { owner: "bad_owner", repo: "demo" },
		});
		expect(badOwner.status).toBe(400);
		expect(await readJson(badOwner)).toMatchObject({
			error: { code: "invalid_owner" },
		});

		const badRepo = await repoHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/bad/repo",
			),
			params: { owner: "luhanxin", repo: "bad/repo" },
		});
		expect(badRepo.status).toBe(400);
		expect(await readJson(badRepo)).toMatchObject({
			error: { code: "invalid_repo" },
		});
	});

	test("GET /repos returns 404 for repositories outside the portfolio", async () => {
		const response = await repoHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/other/missing",
			),
			params: { owner: "other", repo: "missing" },
		});
		expect(response.status).toBe(404);
		expect(await readJson(response)).toMatchObject({
			error: { code: "github_repo_not_found" },
		});
	});

	test("GET /repos matches portfolio repos case-insensitively", async () => {
		const response = await repoHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo",
			),
			params,
		});
		expect(response.status).toBe(200);
		expect(await readJson(response)).toMatchObject({ data: repoEntry });
	});

	test("GET /commits validates page and forwards it to the service", async () => {
		const invalid = await commitsHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/commits?page=99",
			),
			params,
		});
		expect(invalid.status).toBe(400);
		expect(await readJson(invalid)).toMatchObject({
			error: { code: "invalid_query" },
		});

		const response = await commitsHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/commits?page=2",
			),
			params,
		});
		expect(response.status).toBe(200);
		expect(getProjectCommitsMock).toHaveBeenCalledWith({
			data: { owner: "luhanxin", repo: "demo", page: 2 },
		});
		expect(await readJson(response)).toMatchObject({
			data: { page: 2 },
		});
	});

	test("GET /commits rejects repositories not in the portfolio before calling GitHub", async () => {
		const response = await commitsHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/other/missing/commits",
			),
			params: { owner: "other", repo: "missing" },
		});
		expect(response.status).toBe(404);
		expect(getProjectCommitsMock).not.toHaveBeenCalled();
	});

	test("GET /commits/{sha} validates sha, handles misses and returns detail", async () => {
		const invalid = await commitHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/commits/xyz",
			),
			params: { ...params, sha: "xyz" },
		});
		expect(invalid.status).toBe(400);
		expect(await readJson(invalid)).toMatchObject({
			error: { code: "invalid_sha" },
		});

		getProjectCommitMock.mockResolvedValueOnce(null);
		const missing = await commitHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/commits/abc1234",
			),
			params: { ...params, sha: "abc1234" },
		});
		expect(missing.status).toBe(404);
		expect(await readJson(missing)).toMatchObject({
			error: { code: "github_commit_not_found" },
		});

		const ok = await commitHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/commits/abc1234",
			),
			params: { ...params, sha: "abc1234" },
		});
		expect(ok.status).toBe(200);
		expect(await readJson(ok)).toMatchObject({ data: { sha: "abc1234" } });
	});

	test("GET /activity returns activity items", async () => {
		const response = await activityHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/activity",
			),
			params,
		});
		expect(response.status).toBe(200);
		expect(await readJson(response)).toMatchObject({
			data: { items: [{ month: "2026-01", count: 3 }] },
		});
	});

	test("GET /readme defaults to en, accepts zh and rejects invalid lang", async () => {
		const invalid = await readmeHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/readme?lang=fr",
			),
			params,
		});
		expect(invalid.status).toBe(400);

		const response = await readmeHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/readme?lang=zh",
			),
			params,
		});
		expect(response.status).toBe(200);
		expect(getProjectReadmeMock).toHaveBeenCalledWith({
			data: { owner: "luhanxin", repo: "demo", lang: "zh" },
		});

		getProjectReadmeMock.mockResolvedValueOnce(null);
		const missing = await readmeHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/readme",
			),
			params,
		});
		expect(missing.status).toBe(404);
		expect(await readJson(missing)).toMatchObject({
			error: { code: "github_readme_not_found" },
		});
	});

	test("GET /code normalizes paths, rejects traversal and handles misses", async () => {
		const unsafe = await codeHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/code?path=../secret",
			),
			params,
		});
		expect(unsafe.status).toBe(400);

		const response = await codeHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/code?path=%2Fsrc%2F",
			),
			params,
		});
		expect(response.status).toBe(200);
		expect(getProjectCodeMock).toHaveBeenCalledWith({
			data: { owner: "luhanxin", repo: "demo", path: "src" },
		});

		getProjectCodeMock.mockResolvedValueOnce(null);
		const missing = await codeHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/github/repos/luhanxin/demo/code?path=missing",
			),
			params,
		});
		expect(missing.status).toBe(404);
		expect(await readJson(missing)).toMatchObject({
			error: { code: "github_path_not_found" },
		});
	});

	test("GET /language-stats returns GitHub overview", async () => {
		const response = await languageStatsHandlers.GET({
			request: new Request("https://dam.test/api/v1/github/language-stats"),
		});
		expect(response.status).toBe(200);
		expect(await readJson(response)).toMatchObject({
			data: { totalRepos: 1, totalStars: 10 },
		});
	});

	test("maps service failures to the standard error envelope", async () => {
		getProjectReposMock.mockRejectedValueOnce(new Error("github unavailable"));
		const response = await projectsHandlers.GET({
			request: new Request("https://dam.test/api/v1/github/projects"),
		});
		expect(response.status).toBe(400);
		expect(await readJson(response)).toMatchObject({
			error: { code: "request_failed", message: "github unavailable" },
		});
	});
});
