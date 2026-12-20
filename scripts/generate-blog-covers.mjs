// 为博客文章生成封面图并保存为本地 WebP（1200×630）
// 图片由 https://imglink.ai 按 URL 生成，首次较慢，之后可重复执行（同 prompt + version 结果稳定）
// 用法：pnpm generate-covers [--only <slug>]
// 可选：IMGLINK_API_KEY=xxx pnpm generate-covers
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const OUT_DIR = "public/blog-covers";
const ENDPOINT = "https://imglink.ai/images";
const API_KEY = process.env.IMGLINK_API_KEY || "anonymous";

const COVERS = [
	{
		slug: "blog-cover-images-and-toc-upgrade",
		prompt:
			"warm hand-drawn journal collage of code notebook and sakura petals on dark brown desk cinematic editorial illustration no text",
	},
	{
		slug: "mcp-tool-suites-practice-sop-star",
		prompt:
			"Warm hand-drawn engineering journal collage on a dark walnut desk: small sketched toolboxes, database cylinders, message envelopes, vector nodes, compass and checklist cards arranged like a map, sakura petals and a brass ruler, cream paper texture, muted sakura pink and ember orange accents, cozy editorial illustration, top-down flat lay, no readable text, no watermark, wide banner",
	},
	{
		slug: "mcp-tool-protocol-design-star",
		prompt:
			"Warm hand-drawn engineering journal collage on a dark walnut desk: sketched protocol flow diagram with small plug sockets and cable paths connecting a paper card to database cylinder, message queue, vector nodes and compass, tiny key and checkbox cards, sakura petals and brass ruler, cream paper texture, muted sakura pink and ember orange accents, cozy editorial illustration, top-down flat lay, no readable text, no watermark, wide banner",
	},
	{
		slug: "mcp-security-and-idempotency-star",
		prompt:
			"Warm hand-drawn engineering journal collage on a dark walnut desk: sketched shield with a small lock and key, a paper checklist with checkmarks, a database cylinder behind a red-tinted velvet rope, a repeat-arrows loop stamp next to a clipboard, tiny magnifying glass and padlock, sakura petals and brass ruler, cream paper texture, muted sakura pink and ember orange accents, cozy editorial illustration, top-down flat lay, no readable text, no watermark, wide banner",
	},
	{
		slug: "i18n-locale-switch-without-reload",
		prompt:
			"Warm hand-drawn travel journal collage on a dark walnut desk: two overlapping open notebooks, one with Chinese-style ink marks and one with English-style letterforms, connected by a small glowing orb and curved arrows, scattered sakura petals, soft candlelight, cream paper texture, muted sakura pink and ember orange accents, cozy editorial illustration, top-down flat lay, no readable text, no watermark, wide banner",
	},
];

await mkdir(OUT_DIR, { recursive: true });

const onlyIndex = process.argv.indexOf("--only");
const only = onlyIndex >= 0 ? process.argv[onlyIndex + 1] : undefined;

for (const { slug, prompt } of COVERS) {
	if (only && slug !== only) continue;
	const url = new URL(ENDPOINT);
	url.searchParams.set("prompt", prompt);
	url.searchParams.set("width", "1200");
	url.searchParams.set("height", "630");
	url.searchParams.set("version", "1");
	url.searchParams.set("model", "nano-banana-2");
	url.searchParams.set("key", API_KEY);

	const output = `${OUT_DIR}/${slug}.webp`;
	console.log(`generating ${slug} ...`);

	const response = await fetch(url);
	if (!response.ok) {
		throw new Error(
			`imglink.ai failed for ${slug}: ${response.status} ${response.statusText}`,
		);
	}

	const source = Buffer.from(await response.arrayBuffer());
	await sharp(source)
		.resize(1200, 630, { fit: "cover" })
		.webp({ quality: 82 })
		.toFile(output);

	console.log(`saved ${output}`);
}
