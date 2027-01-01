import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, test } from "@rstest/core";
import { isIosDevice } from "#/components/pwa/pwa-utils";
import { WEB_MANIFEST } from "#/components/pwa/web-manifest";

const publicDir = resolve(process.cwd(), "public");
const readPublic = (path: string) =>
	readFileSync(resolve(publicDir, path), "utf8");

describe("PWA assets", () => {
	test("manifest declares a standalone app with required icons", () => {
		expect(WEB_MANIFEST.display).toBe("standalone");
		expect(WEB_MANIFEST.start_url).toBe("/");
		expect(WEB_MANIFEST.name).toContain("DAM");
		expect(WEB_MANIFEST.short_name).toBe("DAM");

		const sizes = WEB_MANIFEST.icons.map((icon) => icon.sizes);
		expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
		expect(WEB_MANIFEST.icons.some((icon) => icon.purpose === "maskable")).toBe(
			true,
		);
		for (const icon of WEB_MANIFEST.icons) {
			expect(existsSync(resolve(publicDir, icon.src.replace(/^\//, "")))).toBe(
				true,
			);
		}
		for (const shortcut of WEB_MANIFEST.shortcuts) {
			expect(shortcut.url.startsWith("/")).toBe(true);
		}
		expect(
			WEB_MANIFEST.shortcuts.some((item) => item.url === "/tools/resume"),
		).toBe(true);
		expect(WEB_MANIFEST.categories).toContain("tools");
	});

	test("service worker precaches the app shell and falls back offline", () => {
		const sw = readPublic("sw.js");
		expect(sw).toContain('addEventListener("install"');
		expect(sw).toContain('addEventListener("activate"');
		expect(sw).toContain('addEventListener("fetch"');
		expect(sw).toContain('"/manifest.webmanifest"');
		expect(sw).toContain('"/icons/apple-touch-icon.png"');
		expect(sw).toContain("handleNavigation");
		expect(sw).toContain("SKIP_WAITING");
	});

	test("apple touch icon exists for iOS home screen", () => {
		expect(existsSync(resolve(publicDir, "icons/apple-touch-icon.png"))).toBe(
			true,
		);
	});
});

describe("isIosDevice", () => {
	test("detects iPhone, iPad and iPod user agents", () => {
		expect(
			isIosDevice(
				"Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
			),
		).toBe(true);
		expect(
			isIosDevice(
				"Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
			),
		).toBe(true);
		expect(isIosDevice("Mozilla/5.0 (iPod touch; CPU iPhone OS 15_0)")).toBe(
			true,
		);
	});

	test("detects iPadOS desktop mode by touch points", () => {
		const macUserAgent =
			"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
		expect(isIosDevice(macUserAgent, 5)).toBe(true);
		expect(isIosDevice(macUserAgent, 0)).toBe(false);
	});

	test("returns false for Android and desktop browsers", () => {
		expect(isIosDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8)")).toBe(false);
		expect(
			isIosDevice(
				"Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120",
			),
		).toBe(false);
	});
});
