import type { PostMeta } from "./index";

/**
 * 博客内容打包读取：
 * 用 Vite import.meta.glob 在构建期把 posts-index.json 与 posts/*.md 内联进产物，
 * 避免生产环境（Nitro / Vercel）里相对路径 fs.readFile 找不到源文件。
 */
const indexModules = import.meta.glob("../../data/posts-index.json", {
	query: "?raw",
	import: "default",
	eager: true,
});

const postModules = import.meta.glob("../../data/posts/*.md", {
	query: "?raw",
	import: "default",
	eager: true,
});

function firstStringModule(mods: Record<string, unknown>): string | undefined {
	for (const value of Object.values(mods)) {
		if (typeof value === "string") return value;
	}
	return undefined;
}

export function readPostsIndex(): PostMeta[] {
	const raw = firstStringModule(indexModules);
	if (!raw) return [];
	try {
		const parsed = JSON.parse(raw) as unknown;
		return Array.isArray(parsed) ? (parsed as PostMeta[]) : [];
	} catch {
		return [];
	}
}

export function readPostMarkdown(filePath: string): string | undefined {
	const normalized = filePath.replace(/^\.?\//, "");
	const suffix = `/${normalized}`;
	for (const [key, value] of Object.entries(postModules)) {
		if (key.endsWith(suffix) && typeof value === "string") {
			return value;
		}
	}
	return undefined;
}
