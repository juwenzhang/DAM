import { fileURLToPath } from "node:url";
import { defineConfig } from "@rstest/core";
import { definePlaywrightConfig } from "@rstest/playwright/config";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const srcDir = fileURLToPath(new URL("./src", import.meta.url));

/**
 * E2E / 视觉回归配置：
 * - 使用 @rstest/playwright 的 Node 侧浏览器 fixture
 * - globalSetup 会自动启动 `vite preview`（隔离真实后端，使用 seed fallback）
 */
export default defineConfig({
	root: rootDir,
	extends: definePlaywrightConfig({
		launchOptions: {
			args: [
				"--font-render-hinting=none",
				"--disable-lcd-text",
				"--force-color-profile=srgb",
			],
		},
		contextOptions: {
			viewport: { width: 1440, height: 900 },
			deviceScaleFactor: 1,
			colorScheme: "dark",
			reducedMotion: "reduce",
			locale: "zh-CN",
			timezoneId: "Asia/Shanghai",
		},
		trace: process.env.CI ? "retain-on-failure" : "off",
	}),
	testEnvironment: "node",
	globals: false,
	include: ["tests/e2e/**/*.test.ts"],
	globalSetup: "./tests/e2e/global-setup.ts",
	resolve: {
		alias: {
			"#": srcDir,
			"@": srcDir,
		},
	},
	testTimeout: 60_000,
	hookTimeout: 120_000,
	teardownTimeout: 15_000,
	retry: process.env.CI ? 1 : 0,
	expect: {
		poll: { timeout: 10_000 },
	},
});
