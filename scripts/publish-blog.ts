import { readFile } from "node:fs/promises";
import path from "node:path";

process.loadEnvFile?.(path.resolve(process.cwd(), ".env.local"));

const { createCliOwnerActor } = await import(
	"../src/modules/auth/application/cli-actor.server"
);
const { parseImportedMarkdown, publishPost } = await import(
	"../src/modules/blog/application/publish.service.server"
);

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith("--"));
const asDraft = args.includes("--draft");
if (!file) {
	console.error("用法：pnpm blog:publish <file.md> [--draft]");
	process.exit(1);
}

const raw = await readFile(path.resolve(process.cwd(), file), "utf-8");
const parsed = parseImportedMarkdown(raw, path.basename(file));
const result = await publishPost(
	{
		...parsed,
		status: asDraft ? "draft" : "published",
	},
	{ actor: createCliOwnerActor("blog-publish") },
);
console.log(JSON.stringify(result, null, 2));
process.exit(0);
