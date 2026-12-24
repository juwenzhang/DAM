import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "tsdown";

const packageDir = path.dirname(fileURLToPath(import.meta.url));
const rootSrc = path.resolve(packageDir, "../../src");

export default defineConfig({
	entry: ["src/index.ts"],
	format: ["esm"],
	platform: "node",
	target: "node22",
	outDir: "dist",
	clean: true,
	dts: false,
	alias: {
		"#/": `${rootSrc}/`,
		"@/": `${rootSrc}/`,
	},
});
