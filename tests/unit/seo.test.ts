import { imagekitUrl } from "@dam/domain/media/imagekit-paths";
import type { SiteProfileData } from "@dam/domain/site/profile";
import { describe, expect, test } from "@rstest/core";
import {
	absoluteUrl,
	DEFAULT_OG_IMAGE,
	jsonLdBlogPosting,
	jsonLdBreadcrumb,
	jsonLdCollectionPage,
	jsonLdFaq,
	jsonLdItemList,
	jsonLdPerson,
	jsonLdProfilePage,
	jsonLdSoftwareSourceCode,
	jsonLdWebApplication,
	jsonLdWebsite,
	pageHead,
	SITE_NAME,
	SITE_URL,
} from "#/lib/seo";
import { PROFILE } from "#/modules/site/seed/profile.seed";

function metaContent(
	meta: NonNullable<ReturnType<typeof pageHead>["meta"]>,
	key: "name" | "property",
	value: string,
): string | undefined {
	const entry = meta.find((item) => {
		if (!item || typeof item !== "object") return false;
		const record = item as Record<string, unknown>;
		return record[key] === value;
	});
	if (!entry || typeof entry !== "object") return undefined;
	return (entry as Record<string, unknown>).content as string | undefined;
}

describe("absoluteUrl", () => {
	test("normalizes site paths and keeps external URLs intact", () => {
		expect(absoluteUrl("/blog/hello")).toBe(`${SITE_URL}/blog/hello`);
		expect(absoluteUrl("about")).toBe(`${SITE_URL}/about`);
		expect(absoluteUrl("https://example.com/a")).toBe("https://example.com/a");
		expect(absoluteUrl("http://example.com/a")).toBe("http://example.com/a");
	});
});

describe("pageHead", () => {
	test("generates title, description, robots, Open Graph, Twitter and canonical", () => {
		const head = pageHead({
			title: "测试标题",
			description: "测试描述",
			path: "/about",
		});

		const meta = head.meta ?? [];
		expect(meta[0]).toEqual({ title: "测试标题" });
		expect(metaContent(meta, "name", "description")).toBe("测试描述");
		expect(metaContent(meta, "name", "robots")).toContain("index, follow");
		expect(metaContent(meta, "property", "og:site_name")).toBe(SITE_NAME);
		expect(metaContent(meta, "property", "og:title")).toBe("测试标题");
		expect(metaContent(meta, "property", "og:description")).toBe("测试描述");
		expect(metaContent(meta, "property", "og:image")).toBe(DEFAULT_OG_IMAGE);
		expect(metaContent(meta, "name", "twitter:card")).toBe(
			"summary_large_image",
		);
		expect(head.links).toEqual([
			{ rel: "canonical", href: absoluteUrl("/about") },
		]);
	});

	test("supports noIndex, canonical false, article meta, custom image and JSON-LD escaping", () => {
		const head = pageHead({
			title: "文章",
			description: "摘要",
			path: "/blog/post",
			image: "https://ik.imagekit.io/demo/cover.webp",
			type: "article",
			noIndex: true,
			canonical: false,
			article: {
				publishedTime: "2026-01-01",
				modifiedTime: "2026-01-02",
				section: "Engineering",
				author: "https://github.com/juwenzhang",
			},
			jsonLd: [
				{ "@type": "Thing", name: "</script><script>alert(1)</script>" },
			],
		});

		const meta = head.meta ?? [];
		expect(metaContent(meta, "name", "robots")).toBe("noindex, follow");
		expect(metaContent(meta, "property", "og:type")).toBe("article");
		expect(metaContent(meta, "property", "article:published_time")).toBe(
			"2026-01-01",
		);
		expect(metaContent(meta, "property", "article:modified_time")).toBe(
			"2026-01-02",
		);
		expect(metaContent(meta, "property", "article:section")).toBe(
			"Engineering",
		);
		expect(metaContent(meta, "property", "article:author")).toBe(
			"https://github.com/juwenzhang",
		);
		expect(head.links).toBeUndefined();
		expect(head.scripts?.[0]?.type).toBe("application/ld+json");
		expect(head.scripts?.[0]?.children).not.toContain("</script>");
		expect(head.scripts?.[0]?.children).toContain("\\u003c/script>");
	});

	test("omits scripts when no JSON-LD is provided", () => {
		const head = pageHead({
			title: "无脚本",
			description: "无",
			path: "/",
		});
		expect(head.scripts).toBeUndefined();
	});
});

describe("JSON-LD builders", () => {
	const profile: SiteProfileData = {
		...PROFILE,
		name: "Test User",
		handle: "tester",
		school: "测试大学",
		schoolEn: "Test University",
		focus: "前端",
		focusEn: "Frontend",
		github: "https://github.com/tester",
		twitter: "",
		juejin: "",
		emails: ["test@example.com"],
		techStack: ["TypeScript", "React"],
	};

	test("jsonLdPerson describes the site owner", () => {
		const ld = jsonLdPerson(profile);
		expect(ld["@type"]).toBe("Person");
		expect(ld.name).toBe("Test User");
		expect(ld.alternateName).toBe("tester");
		expect(ld.email).toBe("mailto:test@example.com");
		expect(ld.url).toBe(absoluteUrl("/about"));
		expect(ld.image).toBe(imagekitUrl("dam-site/avatar.webp"));
		expect(ld.sameAs).toEqual(["https://github.com/tester"]);
		expect(ld.knowsAbout).toEqual(["TypeScript", "React"]);
	});

	test("jsonLdWebsite uses dynamic profile data", () => {
		const ld = jsonLdWebsite(profile);
		expect(ld["@type"]).toBe("WebSite");
		expect(ld.url).toBe(SITE_URL);
		expect(ld.description).toContain("Test User");
		expect(ld.description).toContain("tester");
		expect(ld.description).toContain("前端");
		expect(ld.author).toMatchObject({ name: "Test User" });
	});

	test("collection, profile, breadcrumb, item list and FAQ builders", () => {
		const collection = jsonLdCollectionPage(
			{
				name: "经历",
				description: "经历描述",
				path: "/about/experience",
			},
			profile,
		);
		expect(collection.url).toBe(absoluteUrl("/about/experience"));
		expect(collection.about).toMatchObject({ name: "Test User" });

		const profilePage = jsonLdProfilePage(profile);
		expect(profilePage["@type"]).toBe("ProfilePage");
		expect(profilePage.url).toBe(absoluteUrl("/about"));

		const breadcrumb = jsonLdBreadcrumb([
			{ name: "首页", path: "/" },
			{ name: "关于", path: "/about" },
		]);
		expect(breadcrumb.itemListElement).toEqual([
			{
				"@type": "ListItem",
				position: 1,
				name: "首页",
				item: absoluteUrl("/"),
			},
			{
				"@type": "ListItem",
				position: 2,
				name: "关于",
				item: absoluteUrl("/about"),
			},
		]);

		const itemList = jsonLdItemList("列表", [
			{ name: "A", path: "/a", description: "描述 A" },
			{ name: "B", path: "/b" },
		]);
		expect(itemList.numberOfItems).toBe(2);
		expect(itemList.itemListElement).toEqual([
			{
				"@type": "ListItem",
				position: 1,
				name: "A",
				url: absoluteUrl("/a"),
				description: "描述 A",
			},
			{ "@type": "ListItem", position: 2, name: "B", url: absoluteUrl("/b") },
		]);

		const faq = jsonLdFaq([
			{ question: "Q1", answer: "A1" },
			{ question: "Q2", answer: "A2" },
		]);
		const mainEntity = faq.mainEntity as Array<Record<string, unknown>>;
		expect(mainEntity).toHaveLength(2);
		expect(mainEntity[0]).toEqual({
			"@type": "Question",
			name: "Q1",
			acceptedAnswer: { "@type": "Answer", text: "A1" },
		});
	});

	test("blog posting and software source code builders", () => {
		const post = jsonLdBlogPosting(
			{
				slug: "hello-world",
				title: "Hello World",
				description: "Post description",
				date: "2026-01-01",
				tags: ["react", "typed"],
			},
			profile,
		);
		expect(post.headline).toBe("Hello World");
		expect(post.url).toBe(absoluteUrl("/blog/hello-world"));
		expect(post.keywords).toBe("react, typed");
		expect(post.image).toEqual([absoluteUrl(DEFAULT_OG_IMAGE)]);
		expect(post.author).toMatchObject({ name: "Test User" });

		const repo = jsonLdSoftwareSourceCode(
			{
				title: "DAM",
				fullName: "tester/DAM",
				description: "Personal hub",
				url: "https://github.com/tester/DAM",
				language: "TypeScript",
				keywords: ["TanStack", "React"],
				createdAt: "2025-01-01T00:00:00Z",
				pushedAt: "2026-01-01T00:00:00Z",
				path: "/about/projects/github/tester/DAM",
			},
			profile,
		);
		expect(repo["@type"]).toBe("SoftwareSourceCode");
		expect(repo.programmingLanguage).toBe("TypeScript");
		expect(repo.codeRepository).toBe("https://github.com/tester/DAM");
		expect(repo.dateCreated).toBe("2025-01-01T00:00:00Z");
		expect(repo.dateModified).toBe("2026-01-01T00:00:00Z");
		expect(repo.url).toBe(absoluteUrl("/about/projects/github/tester/DAM"));
	});

	test("jsonLdWebApplication describes public in-site tools", () => {
		const app = jsonLdWebApplication({
			name: "Resume Editor",
			description: "Edit resumes online",
			path: "/tools/resume",
			featureList: ["A4 preview", "ATS check"],
		});
		expect(app["@type"]).toBe("WebApplication");
		expect(app.name).toBe("Resume Editor");
		expect(app.url).toBe(absoluteUrl("/tools/resume"));
		expect(app.applicationCategory).toBe("UtilitiesApplication");
		expect(app.featureList).toBe("A4 preview, ATS check");
		expect(app.isPartOf).toMatchObject({ "@id": `${SITE_URL}/#website` });
	});
});
