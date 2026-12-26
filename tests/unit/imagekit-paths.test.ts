import { describe, expect, test } from "@rstest/core";
import {
	blogCoverFolder,
	blogCoverPath,
	IMAGEKIT_DIRS,
	imagekitUrl,
	isImageKitPath,
	materialIconsBaseUrl,
	materialIconUrl,
	normalizeImageKitPath,
	postMarkdownFolder,
	postMarkdownPath,
	projectCoverFolder,
	projectCoverKey,
	projectCoverPath,
	socialIconUrl,
} from "#/modules/media/domain/imagekit-paths";

describe("imagekit path conventions", () => {
	test("builds post and blog cover paths", () => {
		expect(postMarkdownFolder("hello-world")).toBe("/dam-posts/hello-world");
		expect(postMarkdownPath("hello-world", "v3")).toBe(
			"dam-posts/hello-world/v3.md",
		);
		expect(blogCoverFolder("hello-world")).toBe("/dam-blog-covers/hello-world");
		expect(blogCoverPath("hello-world", "v2")).toBe(
			"dam-blog-covers/hello-world/v2.webp",
		);
		expect(IMAGEKIT_DIRS.projects).toBe("dam-projects");
	});

	test("sanitizes project cover keys and paths", () => {
		expect(projectCoverKey("Owner Name", "Repo_Name.v2")).toBe(
			"owner-name-repo_name.v2",
		);
		expect(projectCoverKey("---", "---")).toBe("");
		expect(projectCoverFolder("lhx-space", "agent-engine")).toBe(
			"/dam-projects/covers/lhx-space-agent-engine",
		);
		expect(projectCoverPath("lhx-space", "agent-engine", "v1")).toBe(
			"dam-projects/covers/lhx-space-agent-engine/v1.webp",
		);
	});

	test("normalizes leading slashes", () => {
		expect(normalizeImageKitPath("/a/b/c")).toBe("a/b/c");
		expect(normalizeImageKitPath("///dam-site/a.webp")).toBe("dam-site/a.webp");
	});

	test("builds image URLs and optional transforms", () => {
		expect(imagekitUrl("")).toBe("");
		expect(imagekitUrl("dam-site/avatar.webp")).toMatch(
			/^https:\/\/ik\.imagekit\.io\/[^/]+\/dam-site\/avatar\.webp$/,
		);
		expect(imagekitUrl("dam-site/avatar.webp", "w-400")).toMatch(
			/\/dam-site\/avatar\.webp\?tr=w-400$/,
		);
		expect(imagekitUrl("/legacy/local.webp")).toBe("/legacy/local.webp");
		expect(imagekitUrl("https://example.com/a.webp")).toBe(
			"https://example.com/a.webp",
		);
		expect(
			imagekitUrl("https://ik.imagekit.io/old-endpoint/dam-site/avatar.webp"),
		).toMatch(/\/dam-site\/avatar\.webp$/);
		expect(
			imagekitUrl(
				"https://ik.imagekit.io/old-endpoint/dam-site/avatar.webp",
				"w-64",
			),
		).toMatch(/\/dam-site\/avatar\.webp\?tr=w-64$/);
	});

	test("builds icon helpers and detects relative ImageKit paths", () => {
		expect(materialIconUrl("folder content")).toMatch(
			/dam-projects\/material-icons\/folder%20content\.svg$/,
		);
		expect(materialIconsBaseUrl()).toMatch(/dam-projects\/material-icons\/$/);
		expect(socialIconUrl("qq.svg")).toMatch(/dam-site\/icons\/qq\.svg$/);
		expect(isImageKitPath("dam-site/a.webp")).toBe(true);
		expect(isImageKitPath("/legacy/a.webp")).toBe(false);
		expect(isImageKitPath("https://example.com/a.webp")).toBe(false);
	});
});
