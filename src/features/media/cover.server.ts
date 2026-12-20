import { createHash } from "node:crypto";
import sharp from "sharp";

const IMGLINK_ENDPOINT = "https://imglink.ai/images";

const STYLE_SUFFIX =
	"warm hand-drawn engineering journal collage on a dark walnut desk, cream paper texture, muted sakura pink and ember orange accents, cozy editorial illustration, top-down flat lay, no readable text, no watermark, wide banner";

export interface CoverPromptInput {
	slug: string;
	title: string;
	description?: string;
	tags?: string[];
	prompt?: string;
}

export function buildCoverPrompt(input: CoverPromptInput): string {
	const custom = input.prompt?.trim();
	if (custom) {
		return custom.includes("no text") ? custom : `${custom}, ${STYLE_SUFFIX}`;
	}
	const topics = [
		input.title,
		input.description?.slice(0, 140),
		input.tags?.length ? `themes: ${input.tags.join(", ")}` : "",
	]
		.filter(Boolean)
		.join("；");
	return `Editorial cover illustration about: ${topics}. ${STYLE_SUFFIX}`;
}

export function coverPromptHash(prompt: string): string {
	return createHash("sha256").update(prompt).digest("hex").slice(0, 16);
}

async function renderFallbackCover(slug: string): Promise<Buffer> {
	const hash = createHash("sha256").update(slug).digest("hex");
	const hueA = Number.parseInt(hash.slice(0, 2), 16) % 40;
	const hueB = Number.parseInt(hash.slice(2, 4), 16) % 40;
	const circle = (index: number, size: number, opacity: number) => {
		const x =
			120 +
			((Number.parseInt(hash.slice(index * 4, index * 4 + 2), 16) % 900) | 0);
		const y =
			100 +
			((Number.parseInt(hash.slice(index * 4 + 2, index * 4 + 4), 16) % 430) |
				0);
		return `<circle cx="${x}" cy="${y}" r="${size}" fill="#f3e7e3" fill-opacity="${opacity}"/>`;
	};
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="hsl(${340 + hueA}, 28%, 18%)"/>
      <stop offset="55%" stop-color="hsl(${18 + hueB}, 30%, 22%)"/>
      <stop offset="100%" stop-color="hsl(${345 + hueB}, 26%, 14%)"/>
    </linearGradient>
    <radialGradient id="glow" cx="78%" cy="18%" r="55%">
      <stop offset="0%" stop-color="#e8b4c4" stop-opacity="0.5"/>
      <stop offset="100%" stop-color="#e8b4c4" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glow)"/>
  ${circle(1, 90, 0.08)}
  ${circle(2, 46, 0.12)}
  ${circle(3, 18, 0.16)}
  <g fill="none" stroke="#e8b4c4" stroke-opacity="0.35" stroke-width="3">
    <rect x="70" y="70" width="1060" height="490" rx="28"/>
    <rect x="100" y="100" width="1000" height="430" rx="16" stroke-dasharray="10 14"/>
  </g>
</svg>`;
	return sharp(Buffer.from(svg)).webp({ quality: 82 }).toBuffer();
}

async function generateViaImglink(prompt: string): Promise<Buffer> {
	const apiKey = process.env.IMGLINK_API_KEY || "anonymous";
	const url = new URL(IMGLINK_ENDPOINT);
	url.searchParams.set("prompt", prompt);
	url.searchParams.set("width", "1200");
	url.searchParams.set("height", "630");
	url.searchParams.set("version", "1");
	url.searchParams.set("model", "nano-banana-2");
	url.searchParams.set("key", apiKey);

	const response = await fetch(url, {
		signal: AbortSignal.timeout(45_000),
	});
	if (!response.ok) {
		throw new Error(
			`imglink.ai failed: ${response.status} ${response.statusText}`,
		);
	}
	const source = Buffer.from(await response.arrayBuffer());
	return sharp(source)
		.resize(1200, 630, { fit: "cover" })
		.webp({ quality: 82 })
		.toBuffer();
}

export interface GeneratedCover {
	buffer: Buffer;
	source: "imglink" | "fallback";
	prompt: string;
	promptHash: string;
}

export async function generateCoverBuffer(
	input: CoverPromptInput,
): Promise<GeneratedCover> {
	const prompt = buildCoverPrompt(input);
	const promptHash = coverPromptHash(prompt);
	try {
		const buffer = await generateViaImglink(prompt);
		return { buffer, source: "imglink", prompt, promptHash };
	} catch (error) {
		console.warn(
			"[cover] imglink 生成失败，使用本地降级封面：",
			error instanceof Error ? error.message : error,
		);
		const buffer = await renderFallbackCover(input.slug);
		return { buffer, source: "fallback", prompt, promptHash };
	}
}
