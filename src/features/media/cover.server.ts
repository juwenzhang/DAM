import { createHash } from "node:crypto";
import sharp from "sharp";

const IMGLINK_ENDPOINT = "https://imglink.ai/images";
const OPENROUTER_CHAT_ENDPOINT =
	"https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_OPENROUTER_PROMPT_MODEL = "~z-ai/glm-latest:free";
const MAX_AI_PROMPT_LENGTH = 800;

const STYLE_SUFFIX =
	"warm hand-drawn engineering journal collage on a dark walnut desk, cream paper texture, muted sakura pink and ember orange accents, cozy editorial illustration, top-down flat lay, no readable text, no watermark, wide banner";

const PROJECT_STYLE_SUFFIX =
	"clean isometric product showcase illustration, deep-space navy and obsidian background with faint technical grid, luminous sakura pink and soft violet accents, glassmorphism panels, modular system blocks, subtle glow and rim light, polished 3D editorial tech art, three-quarter composition, no readable text, no letters, no logos, no watermark, wide banner";

export interface CoverPromptInput {
	slug: string;
	title: string;
	description?: string;
	tags?: string[];
	prompt?: string;
	content?: string;
}

function buildCoverPromptBase(input: CoverPromptInput): string {
	const custom = input.prompt?.trim();
	if (custom) return custom;
	const topics = [
		input.title,
		input.description?.slice(0, 140),
		input.tags?.length ? `themes: ${input.tags.join(", ")}` : "",
	]
		.filter(Boolean)
		.join("；");
	return `Editorial cover illustration about: ${topics}.`;
}

export function buildCoverPrompt(input: CoverPromptInput): string {
	const base = buildCoverPromptBase(input);
	const hasStyle =
		base.includes("no text") ||
		base.includes("no readable text") ||
		base.includes("no watermark");
	return hasStyle ? base : `${base}, ${STYLE_SUFFIX}`;
}

export interface ProjectCoverPromptInput {
	slug: string;
	title: string;
	description?: string;
	descriptionEn?: string;
	techStack?: string[];
	status?: string;
	star?: {
		situation?: string;
		task?: string;
		action?: string;
		result?: string;
	};
	prompt?: string;
}

function buildProjectCoverPromptBase(input: ProjectCoverPromptInput): string {
	const custom = input.prompt?.trim();
	if (custom) return custom;
	const star = input.star
		? [
				input.star.situation,
				input.star.task,
				input.star.action,
				input.star.result,
			]
				.map((item) => item?.trim())
				.filter(Boolean)
				.join("; ")
				.slice(0, 260)
		: "";
	const topics = [
		`project: ${input.title}`,
		input.description?.slice(0, 160),
		input.descriptionEn?.slice(0, 120),
		input.techStack?.length
			? `tech stack: ${input.techStack.slice(0, 12).join(", ")}`
			: "",
		input.status ? `status: ${input.status}` : "",
		star ? `highlights: ${star}` : "",
	]
		.filter(Boolean)
		.join("；");
	return `Portfolio project showcase illustration about: ${topics}.`;
}

export function buildProjectCoverPrompt(
	input: ProjectCoverPromptInput,
): string {
	const base = buildProjectCoverPromptBase(input);
	const hasStyle =
		base.includes("no text") ||
		base.includes("no readable text") ||
		base.includes("no watermark");
	return hasStyle ? base : `${base}, ${PROJECT_STYLE_SUFFIX}`;
}

async function requestOpenRouterProjectCoverPrompt(
	input: ProjectCoverPromptInput,
): Promise<string | null> {
	const apiKey = process.env.OPENROUTER_API_KEY?.trim();
	if (!apiKey) return null;
	const model =
		process.env.OPENROUTER_PROJECT_COVER_PROMPT_MODEL?.trim() ||
		process.env.OPENROUTER_COVER_PROMPT_MODEL?.trim() ||
		DEFAULT_OPENROUTER_PROMPT_MODEL;
	const existing = input.prompt?.trim();
	const star = input.star
		? [
				input.star.situation,
				input.star.task,
				input.star.action,
				input.star.result,
			]
				.map((item) => item?.trim())
				.filter(Boolean)
				.join("; ")
		: "";
	const context = [
		`Project name: ${input.title}`,
		input.description ? `Summary (zh): ${input.description.slice(0, 400)}` : "",
		input.descriptionEn
			? `Summary (en): ${input.descriptionEn.slice(0, 400)}`
			: "",
		input.techStack?.length
			? `Tech stack: ${input.techStack.slice(0, 20).join(", ")}`
			: "",
		input.status ? `Project status: ${input.status}` : "",
		star ? `STAR highlights: ${star.slice(0, 600)}` : "",
		existing ? `User direction to refine (keep its intent): ${existing}` : "",
	]
		.filter(Boolean)
		.join("\n");

	const response = await fetch(OPENROUTER_CHAT_ENDPOINT, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${apiKey}`,
			"Content-Type": "application/json",
			"HTTP-Referer": process.env.VITE_SITE_URL || "https://dam.luhanxin.com",
			"X-Title": "DAM Project Cover Prompt",
		},
		body: JSON.stringify({
			model,
			temperature: 0.7,
			max_tokens: 320,
			messages: [
				{
					role: "system",
					content:
						"You are an art director for a personal developer portfolio. Write one concise English image-generation prompt for a wide 1200x630 portfolio project cover. Describe a visual metaphor for the project's product and architecture, key objects, composition, mood and lighting, fitting a deep-space sakura-pink clean tech aesthetic. Keep it under 80 words. Do not mention readable text, letters, logos or watermarks. Return only the prompt without quotes, markdown or explanation.",
				},
				{ role: "user", content: context },
			],
		}),
		signal: AbortSignal.timeout(25_000),
	});
	if (!response.ok) {
		const detail = await response.text().catch(() => "");
		throw new Error(
			`OpenRouter project prompt failed: ${response.status} ${detail.slice(0, 200)}`,
		);
	}
	const data = (await response.json()) as {
		choices?: Array<{ message?: { content?: unknown } }>;
	};
	const raw = parseOpenRouterContent(data.choices?.[0]?.message?.content)
		.trim()
		.replace(/^["'`]+|["'`]+$/g, "")
		.replace(/^prompt:\s*/i, "")
		.trim();
	if (!raw) throw new Error("OpenRouter returned an empty project prompt");
	return raw.slice(0, MAX_AI_PROMPT_LENGTH);
}

export async function generateProjectCoverPromptAI(
	input: ProjectCoverPromptInput,
): Promise<string | null> {
	try {
		return await requestOpenRouterProjectCoverPrompt(input);
	} catch (error) {
		console.warn(
			"[cover] 作品集提示词生成失败，降级使用本地提示词：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}

export async function resolveProjectCoverPrompt(
	input: ProjectCoverPromptInput,
	options: { forceAI?: boolean } = {},
): Promise<ResolvedCoverPrompt> {
	const custom = input.prompt?.trim();
	if (custom && !options.forceAI) {
		return {
			rawPrompt: custom,
			prompt: buildProjectCoverPrompt(input),
			source: "provided",
		};
	}
	const aiPrompt = await generateProjectCoverPromptAI(input);
	if (aiPrompt) {
		return {
			rawPrompt: aiPrompt,
			prompt: buildProjectCoverPrompt({ ...input, prompt: aiPrompt }),
			source: "ai",
		};
	}
	return {
		rawPrompt: buildProjectCoverPromptBase(input),
		prompt: buildProjectCoverPrompt(input),
		source: "local",
	};
}

function parseOpenRouterContent(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return "";
	return content
		.map((part) => {
			if (typeof part === "string") return part;
			if (
				part &&
				typeof part === "object" &&
				"text" in part &&
				typeof part.text === "string"
			) {
				return part.text;
			}
			return "";
		})
		.join("");
}

async function requestOpenRouterCoverPrompt(
	input: CoverPromptInput,
): Promise<string | null> {
	const apiKey = process.env.OPENROUTER_API_KEY?.trim();
	if (!apiKey) return null;
	const model =
		process.env.OPENROUTER_COVER_PROMPT_MODEL?.trim() ||
		DEFAULT_OPENROUTER_PROMPT_MODEL;
	const existing = input.prompt?.trim();
	const context = [
		`Article title: ${input.title}`,
		input.description ? `Summary: ${input.description.slice(0, 500)}` : "",
		input.tags?.length ? `Tags: ${input.tags.join(", ")}` : "",
		input.content ? `Article excerpt:\n${input.content.slice(0, 3000)}` : "",
		existing ? `User direction to refine (keep its intent): ${existing}` : "",
	]
		.filter(Boolean)
		.join("\n");

	const response = await fetch(OPENROUTER_CHAT_ENDPOINT, {
		method: "POST",
		headers: {
			Authorization: `Bearer ${apiKey}`,
			"Content-Type": "application/json",
			"HTTP-Referer": process.env.VITE_SITE_URL || "https://dam.luhanxin.com",
			"X-Title": "DAM Blog Cover Prompt",
		},
		body: JSON.stringify({
			model,
			temperature: 0.7,
			max_tokens: 320,
			messages: [
				{
					role: "system",
					content:
						"You are an art director for a personal engineering blog. Write one concise English image-generation prompt for a wide 1200x630 editorial cover. Describe the main visual metaphor, objects, composition, mood and lighting. Keep it under 80 words. Do not mention readable text, letters, logos or watermarks. Return only the prompt without quotes, markdown or explanation.",
				},
				{ role: "user", content: context },
			],
		}),
		signal: AbortSignal.timeout(25_000),
	});
	if (!response.ok) {
		const detail = await response.text().catch(() => "");
		throw new Error(
			`OpenRouter prompt failed: ${response.status} ${detail.slice(0, 200)}`,
		);
	}
	const data = (await response.json()) as {
		choices?: Array<{ message?: { content?: unknown } }>;
	};
	const raw = parseOpenRouterContent(data.choices?.[0]?.message?.content)
		.trim()
		.replace(/^["'`]+|["'`]+$/g, "")
		.replace(/^prompt:\s*/i, "")
		.trim();
	if (!raw) throw new Error("OpenRouter returned an empty prompt");
	return raw.slice(0, MAX_AI_PROMPT_LENGTH);
}

export async function generateCoverPromptAI(
	input: CoverPromptInput,
): Promise<string | null> {
	try {
		return await requestOpenRouterCoverPrompt(input);
	} catch (error) {
		console.warn(
			"[cover] OpenRouter 提示词生成失败，降级使用本地提示词：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}

export interface ResolvedCoverPrompt {
	/** 返回给编辑器的提示词（不包含站点统一风格后缀） */
	rawPrompt: string;
	/** 实际传给封面生成服务的完整提示词 */
	prompt: string;
	source: "provided" | "ai" | "local";
}

export async function resolveCoverPrompt(
	input: CoverPromptInput,
	options: { forceAI?: boolean } = {},
): Promise<ResolvedCoverPrompt> {
	const custom = input.prompt?.trim();
	if (custom && !options.forceAI) {
		return {
			rawPrompt: custom,
			prompt: buildCoverPrompt(input),
			source: "provided",
		};
	}
	const aiPrompt = await generateCoverPromptAI(input);
	if (aiPrompt) {
		return {
			rawPrompt: aiPrompt,
			prompt: buildCoverPrompt({ ...input, prompt: aiPrompt }),
			source: "ai",
		};
	}
	return {
		rawPrompt: buildCoverPromptBase(input),
		prompt: buildCoverPrompt(input),
		source: "local",
	};
}

export function coverPromptHash(prompt: string): string {
	return createHash("sha256").update(prompt).digest("hex").slice(0, 16);
}

async function renderFallbackCover(
	slug: string,
	variant: "blog" | "project" = "blog",
): Promise<Buffer> {
	const hash = createHash("sha256").update(slug).digest("hex");
	const hueA = Number.parseInt(hash.slice(0, 2), 16) % 40;
	const hueB = Number.parseInt(hash.slice(2, 4), 16) % 40;
	const gradientStops =
		variant === "project"
			? `<stop offset="0%" stop-color="hsl(${225 + hueA}, 42%, 16%)"/>
      <stop offset="55%" stop-color="hsl(${250 + hueB}, 38%, 20%)"/>
      <stop offset="100%" stop-color="hsl(${335 + hueB}, 36%, 18%)"/>`
			: `<stop offset="0%" stop-color="hsl(${340 + hueA}, 28%, 18%)"/>
      <stop offset="55%" stop-color="hsl(${18 + hueB}, 30%, 22%)"/>
      <stop offset="100%" stop-color="hsl(${345 + hueB}, 26%, 14%)"/>`;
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
      ${gradientStops}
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
	promptSource: ResolvedCoverPrompt["source"];
}

export async function generateCoverBuffer(
	input: CoverPromptInput,
): Promise<GeneratedCover> {
	const resolved = await resolveCoverPrompt(input);
	const { prompt, source: promptSource } = resolved;
	const promptHash = coverPromptHash(prompt);
	try {
		const buffer = await generateViaImglink(prompt);
		return { buffer, source: "imglink", prompt, promptHash, promptSource };
	} catch (error) {
		console.warn(
			"[cover] imglink 生成失败，使用本地降级封面：",
			error instanceof Error ? error.message : error,
		);
		const buffer = await renderFallbackCover(input.slug);
		return { buffer, source: "fallback", prompt, promptHash, promptSource };
	}
}

export async function generateProjectCoverBuffer(
	input: ProjectCoverPromptInput,
): Promise<GeneratedCover> {
	const resolved = await resolveProjectCoverPrompt(input);
	const { prompt, source: promptSource } = resolved;
	const promptHash = coverPromptHash(prompt);
	try {
		const buffer = await generateViaImglink(prompt);
		return { buffer, source: "imglink", prompt, promptHash, promptSource };
	} catch (error) {
		console.warn(
			"[cover] 作品集封面生成失败，使用本地降级封面：",
			error instanceof Error ? error.message : error,
		);
		const buffer = await renderFallbackCover(input.slug, "project");
		return { buffer, source: "fallback", prompt, promptHash, promptSource };
	}
}
