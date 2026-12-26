import { describe, expect, test } from "@rstest/core";
import {
	FALLBACK_COLLABORATOR,
	localizedPostDescription,
	localizedPostTitle,
	type PostMeta,
	resolvePostCollaborators,
} from "#/modules/blog/domain/post";

const basePost: PostMeta = {
	slug: "hello-world",
	title: "你好世界",
	titleEn: "Hello World",
	description: "中文摘要",
	descriptionEn: "English description",
	date: "2026-01-01",
	tags: ["test"],
	coverImage: "",
	viewCount: 0,
};

describe("localizedPostTitle", () => {
	test("returns English title when locale is en and translation exists", () => {
		expect(localizedPostTitle(basePost, "en")).toBe("Hello World");
	});

	test("falls back to the original title when translation is missing or locale is zh-CN", () => {
		expect(localizedPostTitle({ ...basePost, titleEn: undefined }, "en")).toBe(
			"你好世界",
		);
		expect(localizedPostTitle(basePost, "zh-CN")).toBe("你好世界");
		expect(localizedPostTitle(basePost, "fr")).toBe("你好世界");
	});
});

describe("localizedPostDescription", () => {
	test("returns English description when locale is en and translation exists", () => {
		expect(localizedPostDescription(basePost, "en")).toBe(
			"English description",
		);
	});

	test("falls back to the original description", () => {
		expect(
			localizedPostDescription({ ...basePost, descriptionEn: undefined }, "en"),
		).toBe("中文摘要");
		expect(localizedPostDescription(basePost, "zh-CN")).toBe("中文摘要");
	});
});

describe("resolvePostCollaborators", () => {
	test("keeps explicit collaborators", () => {
		const collaborators = [
			{
				login: "alice",
				name: "Alice",
				avatarUrl: null,
				role: "author" as const,
			},
		];
		expect(resolvePostCollaborators({ collaborators })).toBe(collaborators);
	});

	test("uses the site profile fallback when collaborators are missing or empty", () => {
		expect(resolvePostCollaborators({})).toEqual([FALLBACK_COLLABORATOR]);
		expect(resolvePostCollaborators({ collaborators: [] })).toEqual([
			FALLBACK_COLLABORATOR,
		]);
	});

	test("supports a custom fallback", () => {
		const fallback = {
			login: "custom",
			name: "Custom Author",
			avatarUrl: "https://example.com/avatar.webp",
			role: "author" as const,
		};
		expect(resolvePostCollaborators({ collaborators: [] }, fallback)).toEqual([
			fallback,
		]);
	});
});
