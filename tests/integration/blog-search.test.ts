import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/cache/redis.server", () => ({
	cacheGetJson: rstest.fn(),
	cacheSetJson: rstest.fn(),
	deleteCacheKey: rstest.fn(),
}));

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { searchPublicPosts } from "#/modules/blog/infrastructure/search.repository.server";

const getPrismaMock = rstest.mocked(getPrisma);

describe("searchPublicPosts fallback", () => {
	beforeEach(() => {
		rstest.spyOn(console, "warn").mockImplementation(() => {});
	});

	test("returns an empty normalized result when the database is unavailable", async () => {
		getPrismaMock.mockImplementation(() => {
			throw new Error("database offline");
		});

		const result = await searchPublicPosts({
			q: "  React  ",
			tag: " TypeScript ",
			collaborator: " juwenzhang ",
		});

		expect(result).toEqual({
			posts: [],
			total: 0,
			totalPublished: 0,
			tags: [],
			collaborators: [],
			hotTerms: [],
			query: {
				q: "React",
				tag: "typescript",
				collaborator: "juwenzhang",
			},
		});
	});

	test("returns empty query values when called without params", async () => {
		getPrismaMock.mockImplementation(() => {
			throw new Error("database offline");
		});
		const result = await searchPublicPosts();
		expect(result.query).toEqual({ q: "", tag: "", collaborator: "" });
		expect(result.posts).toEqual([]);
	});
});
