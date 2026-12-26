import { test } from "@rstest/playwright";
import { BASE_URL, stubExternalRequests, waitForPageReady } from "./helpers";
import { expectVisualMatch } from "./visual";

/**
 * 视觉回归基线：
 * - 基线按平台保存在 tests/e2e/__screenshots__/<name>.<platform>.png
 * - 更新基线：UPDATE_SNAPSHOTS=1 pnpm test:e2e
 * - 只截首屏视口，避免长列表内容波动与图片懒加载影响
 */

async function gotoAndPrepare(
	page: Parameters<typeof stubExternalRequests>[0],
	path: string,
	options: { theme?: "dark" | "light" } = {},
): Promise<void> {
	await page.addInitScript((theme) => {
		try {
			window.localStorage.setItem("dam-theme", theme);
			document.documentElement.setAttribute("data-theme", theme);
		} catch {
			// 隐私模式忽略
		}
	}, options.theme ?? "dark");
	await page.goto(`${BASE_URL}${path}`);
	await waitForPageReady(page, { waitForFonts: true });
}

test.describe("视觉回归", () => {
	test.beforeEach(async ({ page }) => {
		await stubExternalRequests(page, { allowFonts: true });
	});

	test("首页 - 暗色桌面端", async ({ page }) => {
		await gotoAndPrepare(page, "/");
		await expectVisualMatch(page, "home-dark");
	});

	test("首页 - 光色桌面端", async ({ page }) => {
		await gotoAndPrepare(page, "/", { theme: "light" });
		await expectVisualMatch(page, "home-light");
	});

	test("关于页 - 暗色桌面端", async ({ page }) => {
		await gotoAndPrepare(page, "/about");
		await expectVisualMatch(page, "about-dark");
	});

	test("经历页 - 暗色桌面端", async ({ page }) => {
		await gotoAndPrepare(page, "/about/experience");
		await expectVisualMatch(page, "experience-dark");
	});

	test("MCP 工具集市 - 暗色桌面端", async ({ page }) => {
		await gotoAndPrepare(page, "/about/projects/mcp");
		await expectVisualMatch(page, "mcp-market-dark");
	});

	test("博客页 - 暗色桌面端", async ({ page }) => {
		await gotoAndPrepare(page, "/blog");
		await expectVisualMatch(page, "blog-dark");
	});

	test("404 页面 - 暗色桌面端", async ({ page }) => {
		await gotoAndPrepare(page, "/visual-not-found");
		await expectVisualMatch(page, "not-found-dark");
	});
});

test.describe("移动端视觉回归", () => {
	test.beforeEach(async ({ page }) => {
		await stubExternalRequests(page, { allowFonts: true });
	});

	test("首页 - 暗色移动端", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await gotoAndPrepare(page, "/");
		await expectVisualMatch(page, "home-mobile-dark");
	});
});
