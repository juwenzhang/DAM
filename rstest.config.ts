import { fileURLToPath } from "node:url";
import { defineConfig } from "@rstest/core";

const rootDir = fileURLToPath(new URL(".", import.meta.url));
const srcDir = fileURLToPath(new URL("./src", import.meta.url));

/**
 * 单元测试 / 集成测试配置（Node 环境）。
 * E2E 与视觉回归使用独立配置：rstest.e2e.config.ts。
 */
export default defineConfig({
	root: rootDir,
	testEnvironment: "node",
	globals: false,
	include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
	setupFiles: ["./tests/setup/node-env.ts"],
	resolve: {
		alias: {
			"#": srcDir,
			"@": srcDir,
		},
	},
	testTimeout: 15_000,
	hookTimeout: 15_000,
	clearMocks: true,
	restoreMocks: true,
});
