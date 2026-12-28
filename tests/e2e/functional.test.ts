import { expect, test } from "@rstest/playwright";
import { BASE_URL, stubExternalRequests } from "./helpers";

test.beforeEach(async ({ page }) => {
	await stubExternalRequests(page);
});

test.describe("首页", () => {
	test("展示个人 Hero、主导航与页脚", async ({ page }) => {
		await page.goto(`${BASE_URL}/`);

		await expect(page).toHaveTitle(/DAM/);
		await expect(
			page.getByRole("heading", { level: 1, name: "你好，我是 luhanxin" }),
		).toBeVisible();

		const nav = page.getByRole("navigation", { name: "主导航" });
		await expect(nav.getByRole("link", { name: "首页" })).toBeVisible();
		await expect(nav.getByRole("link", { name: "博客" })).toBeVisible();
		await expect(nav.getByRole("link", { name: "关于" })).toBeVisible();

		await expect(page.locator("footer")).toContainText("DAM · luhanxin");
	});

	test("联系方式下拉菜单 hover 展示 5 项且不撑高 Header", async ({ page }) => {
		await page.goto(`${BASE_URL}/`);
		const header = page.locator("header.site-header");
		await expect(header).toBeVisible();

		const before = await header.boundingBox();
		expect(before).not.toBeNull();

		const trigger = page.getByRole("button", { name: "联系方式" });
		await trigger.hover();

		const menu = page.getByRole("menu", { name: "联系方式" });
		await expect(menu).toBeVisible();
		await expect(menu.getByRole("menuitem")).toHaveCount(5);

		const after = await header.boundingBox();
		expect(after).not.toBeNull();
		expect(Math.abs((after?.height ?? 0) - (before?.height ?? 0))).toBeLessThan(
			1,
		);

		await page.keyboard.press("Escape");
		await expect(menu).toBeHidden();
	});
});

test.describe("主题与国际化", () => {
	test("主题切换会更新 html[data-theme]、本地存储并在刷新后保持", async ({
		page,
	}) => {
		await page.goto(`${BASE_URL}/`);

		await page.getByRole("button", { name: "光色" }).click();
		await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
		expect(
			await page.evaluate(() => window.localStorage.getItem("dam-theme")),
		).toBe("light");

		await page.getByRole("button", { name: "暗色" }).click();
		await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");

		await page.reload();
		await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
		await expect(page.getByRole("button", { name: "暗色" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
	});

	test("中英文切换保持页面并更新 URL、lang 与内容", async ({ page }) => {
		await page.goto(`${BASE_URL}/`);
		await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");

		await page.getByRole("button", { name: "切换到 English" }).click();
		await expect(page).toHaveURL(/\/en\/?$/);
		await expect(page.locator("html")).toHaveAttribute("lang", "en");
		await expect(
			page.getByRole("heading", { level: 1, name: /Hi, I'm luhanxin/ }),
		).toBeVisible();

		await page.getByRole("button", { name: "Switch to Chinese" }).click();
		await expect(page).not.toHaveURL(/\/en\/?$/);
		await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
		await expect(
			page.getByRole("heading", { level: 1, name: "你好，我是 luhanxin" }),
		).toBeVisible();
	});
});

test.describe("关于页与经历页", () => {
	test("关于页展示页签、核心内容区块并可以切换到经历", async ({ page }) => {
		await page.goto(`${BASE_URL}/about`);

		await expect(
			page.getByRole("heading", { level: 1, name: "luhanxin" }),
		).toBeVisible();

		const tabs = page.getByRole("navigation", {
			name: "关于、经历、作品集与照片墙页签",
		});
		await expect(tabs.getByRole("link", { name: "关于" })).toHaveAttribute(
			"aria-current",
			"page",
		);

		for (const heading of [
			"工作与实习经历",
			"精选项目",
			"技术能力",
			"联系方式",
			"常见问题",
		]) {
			await expect(
				page.getByRole("heading", { name: heading }).first(),
			).toBeVisible();
		}

		await tabs.getByRole("link", { name: "经历" }).click();
		await expect(page).toHaveURL(/\/about\/experience$/);
		await expect(tabs.getByRole("link", { name: "经历" })).toHaveAttribute(
			"aria-current",
			"page",
		);
	});

	test("经历页支持按分类筛选", async ({ page }) => {
		await page.goto(`${BASE_URL}/about/experience`);

		const filter = page.getByRole("group", { name: "按经历分类筛选" });
		await expect(filter.getByRole("button", { name: "全部" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);

		const allCards = page.locator("[data-experience-id]");
		const total = await allCards.count();
		expect(total).toBeGreaterThan(4);

		await filter.getByRole("button", { name: "工作", exact: true }).click();
		await expect(filter.getByRole("button", { name: "工作" })).toHaveAttribute(
			"aria-pressed",
			"true",
		);
		const workCount = await allCards.count();
		expect(workCount).toBeGreaterThan(0);
		expect(workCount).toBeLessThan(total);

		await filter.getByRole("button", { name: "项目", exact: true }).click();
		await expect(allCards.first()).toBeVisible();
		expect(await allCards.count()).toBeGreaterThan(0);

		await filter.getByRole("button", { name: "全部" }).click();
		await expect(allCards).toHaveCount(total);
	});
});

test.describe("作品集与博客", () => {
	test("作品集默认跳转 GitHub 并支持切换 MCP / Material Icons 页签", async ({
		page,
	}) => {
		await page.goto(`${BASE_URL}/about/projects`);
		await expect(page).toHaveURL(/\/about\/projects\/github$/);

		const tabs = page.getByRole("navigation", { name: "作品集分类" });
		await expect(tabs.getByRole("link", { name: "GitHub" })).toHaveAttribute(
			"aria-current",
			"page",
		);

		await tabs.getByRole("link", { name: "MCP Market" }).click();
		await expect(page).toHaveURL(/\/about\/projects\/mcp$/);
		await expect(
			page.getByRole("heading", { name: "MCP 工具集市" }).first(),
		).toBeVisible();
		await expect(
			tabs.getByRole("link", { name: "MCP Market" }),
		).toHaveAttribute("aria-current", "page");

		await tabs.getByRole("link", { name: "Material Icons" }).click();
		await expect(page).toHaveURL(/\/about\/projects\/material-icons$/);
		await expect(
			tabs.getByRole("link", { name: "Material Icons" }),
		).toHaveAttribute("aria-current", "page");
	});

	test("无数据库时博客列表仍正常渲染并展示空状态", async ({ page }) => {
		const response = await page.goto(`${BASE_URL}/blog`);
		expect(response?.status()).toBe(200);

		await expect(
			page.getByRole("heading", { level: 1, name: "博客" }),
		).toBeVisible();
		await expect(page.getByText("暂无日志")).toBeVisible();
	});

	test("未知路径返回 404 页面与正确状态码", async ({ page }) => {
		const response = await page.goto(`${BASE_URL}/this-route-does-not-exist`);
		expect(response?.status()).toBe(404);
		await expect(
			page.getByRole("heading", { name: "这段信号不存在" }),
		).toBeVisible();
		await expect(page.getByRole("link", { name: "返回首页" })).toHaveAttribute(
			"href",
			"/",
		);
	});
});

test.describe("旧链接重定向", () => {
	for (const path of ["/work", "/experience", "/internship"]) {
		test(`${path} 返回 307 并跳转到 /about/experience`, async ({ request }) => {
			const response = await request.get(`${BASE_URL}${path}`, {
				maxRedirects: 0,
			});
			expect(response.status()).toBe(307);
			expect(response.headers().location).toBe("/about/experience");
		});
	}
});

test.describe("移动端布局", () => {
	test("移动端可打开导航菜单且页面无横向溢出", async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto(`${BASE_URL}/`);

		const overflow = await page.evaluate(
			() => document.documentElement.scrollWidth - window.innerWidth,
		);
		expect(overflow).toBeLessThanOrEqual(1);

		await page.getByRole("button", { name: "打开菜单" }).click();
		const mobileNav = page.getByRole("navigation", { name: "移动端导航" });
		await expect(mobileNav).toBeVisible();
		await expect(mobileNav.getByRole("link", { name: "博客" })).toBeVisible();
	});
});
