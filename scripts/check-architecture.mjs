// 架构分层检查：保证纯契约 / 领域包不反向依赖应用、各包不引用应用源码，也避免应用绕过包入口直接引用内部文件。
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const errors = [];

function walk(dir, exts) {
	const out = [];
	if (!fs.existsSync(dir)) return out;
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		if (["node_modules", "dist", ".git"].includes(entry.name)) continue;
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) out.push(...walk(full, exts));
		else if (exts.some((ext) => entry.name.endsWith(ext))) out.push(full);
	}
	return out;
}

function specifiersOf(text) {
	const found = [];
	const patterns = [
		/\bfrom\s*["']([^"']+)["']/g,
		/\bimport\s+["']([^"']+)["']/g,
		/\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
		/\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
	];
	for (const pattern of patterns) {
		let match;
		while ((match = pattern.exec(text))) found.push(match[1]);
	}
	return found;
}

const strictPackages = [
	{
		name: "@dam/contracts",
		dir: path.join(root, "packages/contracts/src"),
		allow: (spec, file) => {
			if (spec.startsWith(".")) {
				const target = path.resolve(path.dirname(file), spec);
				return target.startsWith(path.join(root, "packages/contracts/src"));
			}
			return (
				spec === "zod" ||
				spec.startsWith("@dam/domain/") ||
				spec.startsWith("@dam/contracts/")
			);
		},
	},
	{
		name: "@dam/domain",
		dir: path.join(root, "packages/domain/src"),
		allow: (spec, file) => {
			if (spec.startsWith(".")) {
				const target = path.resolve(path.dirname(file), spec);
				return target.startsWith(path.join(root, "packages/domain/src"));
			}
			return spec.startsWith("@dam/domain/");
		},
	},
];

for (const pkg of strictPackages) {
	for (const file of walk(pkg.dir, [".ts", ".tsx"])) {
		const text = fs.readFileSync(file, "utf8");
		for (const spec of specifiersOf(text)) {
			if (!pkg.allow(spec, file)) {
				errors.push(
					`${path.relative(root, file)}: ${pkg.name} 不允许引用 ${spec}`,
				);
			}
		}
	}
}

// 所有工作区包：不得使用应用路径别名，相对引用不得越出包目录
const packagesRoot = path.join(root, "packages");
for (const pkgEntry of fs.readdirSync(packagesRoot, { withFileTypes: true })) {
	if (!pkgEntry.isDirectory()) continue;
	const pkgDir = path.join(packagesRoot, pkgEntry.name);
	const srcDir = path.join(pkgDir, "src");
	for (const file of walk(srcDir, [".ts", ".tsx"])) {
		const relative = path.relative(srcDir, file);
		if (relative.startsWith("generated/")) continue;
		const rel = path.relative(root, file);
		const text = fs.readFileSync(file, "utf8");
		for (const spec of specifiersOf(text)) {
			if (spec.startsWith("#/") || spec.startsWith("@/")) {
				errors.push(`${rel}: 包内不得使用应用路径 "${spec}"`);
			}
			if (spec.startsWith(".")) {
				const target = path.resolve(path.dirname(file), spec);
				if (!target.startsWith(pkgDir)) {
					errors.push(`${rel}: 相对引用越出包目录 "${spec}"`);
				}
			}
		}
	}
}

const appFiles = [
	...walk(path.join(root, "src"), [".ts", ".tsx"]),
	...walk(path.join(root, "tests"), [".ts", ".tsx"]),
	...walk(path.join(root, "scripts"), [".ts", ".tsx", ".mjs"]),
];
for (const file of appFiles) {
	const rel = path.relative(root, file);
	const text = fs.readFileSync(file, "utf8");
	for (const spec of specifiersOf(text)) {
		if (/^#\/modules\/[a-z-]+\/(contracts|domain)\//.test(spec)) {
			errors.push(`${rel}: 请改用 @dam/contracts 或 @dam/domain 包路径，而不是 ${spec}`);
		}
		if (/packages\/[a-z-]+\/src/.test(spec)) {
			errors.push(`${rel}: 不要绕过包入口直接引用内部源码 ${spec}`);
		}
	}
}

if (errors.length > 0) {
	console.error("架构分层检查未通过：");
	for (const error of errors) console.error("  - " + error);
	process.exit(1);
}
console.log("架构分层检查通过");
