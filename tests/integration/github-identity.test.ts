import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("#/modules/site/application/site-content.service.server", () => ({
	getSiteProfile: rstest.fn(),
}));

rstest.mock("#/modules/projects/application/project.service.server", () => ({
	getPublicProjects: rstest.fn(),
}));

import {
	clearGithubIdentityCache,
	getGithubIdentity,
} from "#/modules/github/application/github-identity.server";
import { getPublicProjects } from "#/modules/projects/application/project.service.server";
import { getSiteProfile } from "#/modules/site/application/site-content.service.server";
import { PROFILE } from "#/modules/site/seed/profile.seed";

const getSiteProfileMock = rstest.mocked(getSiteProfile);
const getPublicProjectsMock = rstest.mocked(getPublicProjects);

describe("getGithubIdentity", () => {
	beforeEach(() => {
		clearGithubIdentityCache();
		getSiteProfileMock.mockReset();
		getPublicProjectsMock.mockReset();
		getSiteProfileMock.mockResolvedValue(PROFILE);
		getPublicProjectsMock.mockResolvedValue([]);
	});

	test("parses login from profile GitHub URL and derives unique orgs from projects", async () => {
		getSiteProfileMock.mockResolvedValue({
			...PROFILE,
			github: "https://github.com/Luhanxin/",
		});
		getPublicProjectsMock.mockResolvedValue([
			{ owner: "luhanxin", repo: "same-login" },
			{ owner: "lhx-space", repo: "one" },
			{ owner: "lhx-space", repo: "two" },
			{ owner: "bad owner!", repo: "skipped" },
			{ owner: "Juwenzhang", repo: "org-case" },
		] as never);

		const identity = await getGithubIdentity();
		expect(identity).toEqual({
			login: "Luhanxin",
			orgs: ["lhx-space", "Juwenzhang"],
		});
	});

	test("falls back to profile handle and then the default login", async () => {
		getSiteProfileMock.mockResolvedValueOnce({
			...PROFILE,
			github: "",
			handle: "handle-user",
		});
		await expect(getGithubIdentity()).resolves.toEqual({
			login: "handle-user",
			orgs: [],
		});

		clearGithubIdentityCache();
		getSiteProfileMock.mockResolvedValueOnce({
			...PROFILE,
			github: "",
			handle: "invalid handle!",
		});
		await expect(getGithubIdentity()).resolves.toEqual({
			login: "juwenzhang",
			orgs: [],
		});
	});

	test("caches identity until explicitly cleared", async () => {
		await getGithubIdentity();
		await getGithubIdentity();
		expect(getSiteProfileMock).toHaveBeenCalledTimes(1);
		expect(getPublicProjectsMock).toHaveBeenCalledTimes(1);

		clearGithubIdentityCache();
		await getGithubIdentity();
		expect(getSiteProfileMock).toHaveBeenCalledTimes(2);
		expect(getPublicProjectsMock).toHaveBeenCalledTimes(2);
	});

	test("degrades gracefully when one or both dependencies reject", async () => {
		getSiteProfileMock.mockRejectedValue(new Error("profile down"));
		getPublicProjectsMock.mockResolvedValue([
			{ owner: "lhx-space", repo: "one" },
		] as never);

		await expect(getGithubIdentity()).resolves.toEqual({
			login: "juwenzhang",
			orgs: ["lhx-space"],
		});

		clearGithubIdentityCache();
		getSiteProfileMock.mockResolvedValue(PROFILE);
		getPublicProjectsMock.mockRejectedValue(new Error("projects down"));
		await expect(getGithubIdentity()).resolves.toEqual({
			login: "juwenzhang",
			orgs: [],
		});
	});
});
