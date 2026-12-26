import type { Page } from "@rstest/playwright";

export const E2E_PORT = Number(process.env.E2E_PORT ?? 4173);
export const BASE_URL =
	process.env.E2E_BASE_URL ?? `http://127.0.0.1:${E2E_PORT}`;

const PLACEHOLDER_IMAGE = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3a2a2d"/><stop offset="1" stop-color="#2a1e20"/></linearGradient></defs><rect width="1200" height="630" fill="url(#g)"/></svg>`;

const IMAGE_EXTENSIONS = /\.(?:avif|gif|ico|jpe?g|png|svg|webp)(?:\?.*)?$/i;

function isExternal(url: URL): boolean {
	return url.origin !== new URL(BASE_URL).origin;
}

/**
 * E2E 统一拦截外部网络请求，保证测试不依赖 ImageKit / Google Fonts / 图标 CDN 的可用性：
 * - 图片统一返回固定 SVG 占位图（视觉回归可控）
 * - 非视觉测试直接返回空 CSS，视觉测试允许字体请求以便固定排版字体
 * - 其余外部 API 请求中止，服务端已有 fallback
 */
export async function stubExternalRequests(
	page: Page,
	options: { allowFonts?: boolean } = {},
): Promise<void> {
	const allowFonts = options.allowFonts ?? false;
	await page.route("**/*", async (route) => {
		const request = route.request();
		const rawUrl = request.url();
		let url: URL;
		try {
			url = new URL(rawUrl);
		} catch {
			await route.continue();
			return;
		}
		if (!isExternal(url)) {
			await route.continue();
			return;
		}

		const host = url.hostname;
		const isFont =
			host === "fonts.googleapis.com" ||
			host === "fonts.gstatic.com" ||
			host.endsWith(".fonts.googleapis.com") ||
			host.endsWith(".fonts.gstatic.com");

		if (isFont) {
			if (allowFonts) {
				await route.continue();
			} else if (host === "fonts.googleapis.com") {
				await route.fulfill({
					status: 200,
					contentType: "text/css; charset=utf-8",
					body: "",
				});
			} else {
				await route.abort();
			}
			return;
		}

		const resourceType = request.resourceType();
		const wantsImage =
			resourceType === "image" ||
			IMAGE_EXTENSIONS.test(url.pathname) ||
			url.pathname.includes("/dam-");

		if (wantsImage) {
			await route.fulfill({
				status: 200,
				headers: {
					"content-type": "image/svg+xml; charset=utf-8",
					"access-control-allow-origin": "*",
					"cache-control": "public, max-age=31536000, immutable",
				},
				body: PLACEHOLDER_IMAGE,
			});
			return;
		}

		if (resourceType === "stylesheet") {
			await route.fulfill({
				status: 200,
				contentType: "text/css; charset=utf-8",
				body: "",
			});
			return;
		}

		await route.abort();
	});
}

/** 页面加载后的通用等待：字体（如允许）与基本稳定 */
export async function waitForPageReady(
	page: Page,
	options: { waitForFonts?: boolean } = {},
): Promise<void> {
	await page.waitForLoadState("domcontentloaded");
	if (options.waitForFonts) {
		await page
			.evaluate(async () => {
				try {
					await Promise.race([
						document.fonts.ready,
						new Promise((resolve) => setTimeout(resolve, 5_000)),
					]);
				} catch {
					// 字体加载失败时保持 fallback 字体
				}
			})
			.catch(() => undefined);
	}
	// 等待首屏 rise-in 等入场动画完成，避免截到半透明状态
	await page
		.waitForFunction(
			() => {
				const animated = Array.from(document.querySelectorAll(".rise-in"));
				return animated.every((element) => {
					const style = window.getComputedStyle(element);
					return style.opacity === "1" || style.opacity === "";
				});
			},
			undefined,
			{ timeout: 5_000 },
		)
		.catch(() => undefined);
	// 等待客户端数据请求完成（GitHub 统计等加载骨架消失），避免截到中间态
	await page.waitForFunction(
		() => document.querySelectorAll(".skeleton").length === 0,
		undefined,
		{ timeout: 15_000 },
	);
}
