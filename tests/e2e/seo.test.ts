import { expect, test } from "@rstest/playwright";
import { BASE_URL, stubExternalRequests } from "./helpers";

const SITE_URL = "https://dam.luhanxin.com";

test.describe("站点抓取端点", () => {
	test("robots.txt 放行公开页面并声明 sitemap", async ({ request }) => {
		const response = await request.get(`${BASE_URL}/robots.txt`);
		expect(response.status()).toBe(200);
		expect(response.headers()["content-type"]).toContain("text/plain");

		const body = await response.text();
		expect(body).toContain("User-agent: *");
		expect(body).toContain("Allow: /");
		expect(body).toContain("Disallow: /api/");
		expect(body).toContain(`Sitemap: ${SITE_URL}/sitemap.xml`);
	});

	test("sitemap.xml 包含核心公开路径", async ({ request }) => {
		const response = await request.get(`${BASE_URL}/sitemap.xml`);
		expect(response.status()).toBe(200);
		expect(response.headers()["content-type"]).toContain("application/xml");

		const body = await response.text();
		expect(body).toContain("<urlset");
		for (const path of [
			"/",
			"/blog",
			"/about",
			"/about/experience",
			"/about/projects/github",
			"/about/projects/mcp",
		]) {
			expect(body).toContain(`<loc>${SITE_URL}${path}</loc>`);
		}
	});

	test("llms.txt 输出站点身份与核心页面", async ({ request }) => {
		const response = await request.get(`${BASE_URL}/llms.txt`);
		expect(response.status()).toBe(200);
		expect(response.headers()["content-type"]).toContain("text/plain");

		const body = await response.text();
		expect(body).toContain("# DAM");
		expect(body).toContain("luhanxin");
		expect(body).toContain(`${SITE_URL}/about/experience`);
		expect(body).toContain(`${SITE_URL}/sitemap.xml`);
	});
});

test.describe("页面 Head 与结构化数据", () => {
	test.beforeEach(async ({ page }) => {
		await stubExternalRequests(page);
	});

	test("首页输出 title / description / canonical / Open Graph / Twitter 与 JSON-LD", async ({
		page,
	}) => {
		await page.goto(`${BASE_URL}/`);

		await expect(page).toHaveTitle(/DAM/);
		await expect(page.locator('meta[name="description"]')).toHaveAttribute(
			"content",
			/.+/,
		);
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
			"href",
			`${SITE_URL}/`,
		);
		await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
			"content",
			/DAM/,
		);
		await expect(page.locator('meta[property="og:url"]')).toHaveAttribute(
			"content",
			`${SITE_URL}/`,
		);
		await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute(
			"content",
			"summary_large_image",
		);
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
			"content",
			/index, follow/,
		);
		await expect(page.locator('meta[name="msvalidate.01"]')).toHaveAttribute(
			"content",
			"962C7DBBB30BBA6C05933A278B006946",
		);

		const jsonLd = await page
			.locator('script[type="application/ld+json"]')
			.allTextContents();
		const types = jsonLd.map((raw) => JSON.parse(raw)["@type"]);
		expect(types).toContain("WebSite");
		expect(types).toContain("Person");
	});

	test("关于页 canonical 指向自身并包含面包屑结构化数据", async ({ page }) => {
		await page.goto(`${BASE_URL}/about`);

		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
			"href",
			`${SITE_URL}/about`,
		);

		const jsonLd = await page
			.locator('script[type="application/ld+json"]')
			.allTextContents();
		const parsed = jsonLd.map((raw) => JSON.parse(raw));
		const breadcrumb = parsed.find(
			(item) => item["@type"] === "BreadcrumbList",
		);
		expect(breadcrumb).toBeTruthy();
		expect(Array.isArray(breadcrumb?.itemListElement)).toBe(true);
	});

	test("英文页面 canonical 带 /en 前缀", async ({ page }) => {
		await page.goto(`${BASE_URL}/en/about`);

		await expect(page.locator("html")).toHaveAttribute("lang", "en");
		await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
			"href",
			`${SITE_URL}/en/about`,
		);
	});

	test("404 页面输出 noindex 且没有 canonical", async ({ page }) => {
		await page.goto(`${BASE_URL}/missing-page`);
		await expect(page.locator('meta[name="robots"]')).toHaveAttribute(
			"content",
			/noindex/,
		);
		await expect(page.locator('link[rel="canonical"]')).toHaveCount(0);
	});
});
