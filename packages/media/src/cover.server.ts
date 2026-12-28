import { createHash } from "node:crypto";
import {
	cacheGetBuffer,
	cacheGetJson,
	cacheSetBuffer,
	cacheSetJson,
} from "@dam/server-kit/cache/redis.server";
import sharp from "sharp";

const IMGLINK_ENDPOINT = "https://imglink.ai/images";
const OPENROUTER_CHAT_ENDPOINT =
	"https://openrouter.ai/api/v1/chat/completions";
const DEFAULT_OPENROUTER_PROMPT_MODEL = "~z-ai/glm-latest:free";
const MAX_AI_PROMPT_LENGTH = 800;
const IMGLINK_MODEL = "nano-banana-2";
const IMGLINK_WIDTH = 1200;
const IMGLINK_HEIGHT = 630;
const IMGLINK_VERSION = "1";
const IMGLINK_CACHE_PREFIX = "cover:imglink:v1";
const DEFAULT_COVER_CACHE_TTL_SECONDS = 7 * 24 * 60 * 60;
const IMGLINK_COOLDOWN_KEY = "cover:imglink:cooldown:v1";
const IMGLINK_COOLDOWN_SECONDS = 60;

function readPositiveInt(value: string | undefined, fallback: number): number {
	const parsed = Number.parseInt(value ?? "", 10);
	return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const IMGLINK_CACHE_TTL_SECONDS = readPositiveInt(
	process.env.COVER_CACHE_TTL_SECONDS,
	DEFAULT_COVER_CACHE_TTL_SECONDS,
);

function imglinkCacheKey(prompt: string): string {
	const material = [
		IMGLINK_MODEL,
		String(IMGLINK_WIDTH),
		String(IMGLINK_HEIGHT),
		IMGLINK_VERSION,
		prompt,
	].join("\n");
	return `${IMGLINK_CACHE_PREFIX}:${createHash("sha256").update(material).digest("hex")}`;
}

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

function seededInt(hash: string, offset: number, mod: number): number {
	const chunk = hash.slice(offset, offset + 2) || "00";
	return Number.parseInt(chunk, 16) % mod;
}

function renderBlogFallbackSvg(hash: string): string {
	const tilt = (seededInt(hash, 0, 5) - 2) * 0.35;
	const petalSeed = seededInt(hash, 2, 3);
	const deskLines = Array.from({ length: 14 }, (_, i) => {
		const x = 20 + i * 88 + seededInt(hash, (i + 4) % 16, 14);
		return `<path d="M ${x} 0 C ${x + 22} 180, ${x - 18} 420, ${x + 10} 630" stroke="#a56a43" stroke-opacity="0.14" stroke-width="${2 + (i % 3)}" fill="none"/>`;
	}).join("");
	const petals = Array.from({ length: 11 }, (_, i) => {
		const cx = 40 + seededInt(hash, (i * 3 + 1) % 16, 1120);
		const cy = 28 + seededInt(hash, (i * 3 + 3) % 16, 574);
		const rot = seededInt(hash, (i * 3 + 5) % 16, 360);
		const size = 8 + ((i + petalSeed) % 3) * 4;
		return `<g transform="translate(${cx} ${cy}) rotate(${rot})" opacity="0.78">
			<path d="M 0 0 C ${size * 1.1} ${-size * 0.9}, ${size * 0.6} ${-size * 1.7}, 0 ${-size * 1.25} C ${-size * 0.6} ${-size * 1.7}, ${-size * 1.1} ${-size * 0.9}, 0 0 Z" fill="#e9b4c6"/>
			<path d="M 0 -${size * 0.4} L 0 -${size * 1.05}" stroke="#c9829e" stroke-width="1" opacity="0.55"/>
		</g>`;
	}).join("");
	const dots = Array.from({ length: 26 }, (_, i) => {
		const cx = 200 + seededInt(hash, (i * 2) % 16, 760);
		const cy = 110 + seededInt(hash, (i * 2 + 1) % 16, 400);
		return `<circle cx="${cx}" cy="${cy}" r="${1 + (i % 3) * 0.6}" fill="#b89f83" opacity="0.22"/>`;
	}).join("");

	return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="desk" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#3d2418"/>
      <stop offset="52%" stop-color="#2c1a12"/>
      <stop offset="100%" stop-color="#20130e"/>
    </linearGradient>
    <linearGradient id="paper" x1="0" y1="0" x2="0.9" y2="1">
      <stop offset="0%" stop-color="#fbf4e7"/>
      <stop offset="100%" stop-color="#efe1ca"/>
    </linearGradient>
    <linearGradient id="pink" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f4c3d3"/>
      <stop offset="100%" stop-color="#e58fae"/>
    </linearGradient>
    <linearGradient id="ember" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#f0b07c"/>
      <stop offset="100%" stop-color="#d9794a"/>
    </linearGradient>
    <pattern id="dotgrid" width="24" height="24" patternUnits="userSpaceOnUse">
      <circle cx="12" cy="12" r="1" fill="#b9a88f" opacity="0.35"/>
    </pattern>
    <filter id="shadow" x="-8%" y="-8%" width="116%" height="120%">
      <feDropShadow dx="0" dy="14" stdDeviation="16" flood-color="#120905" flood-opacity="0.42"/>
    </filter>
    <filter id="rough" x="-4%" y="-4%" width="108%" height="108%">
      <feTurbulence type="fractalNoise" baseFrequency="0.018" numOctaves="2" seed="8" result="noise"/>
      <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.8" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
  </defs>

  <rect width="1200" height="630" fill="url(#desk)"/>
  ${deskLines}
  <rect width="1200" height="630" fill="#f4b8cf" opacity="0.035"/>

  <g transform="rotate(${tilt} 600 315)">
    <rect x="137" y="69" width="930" height="510" rx="24" fill="#0d0704" opacity="0.35"/>
    <rect x="125" y="55" width="950" height="520" rx="24" fill="url(#paper)" filter="url(#shadow)"/>
    <rect x="125" y="55" width="950" height="520" rx="24" fill="url(#dotgrid)"/>
    <rect x="146" y="78" width="908" height="474" rx="15" fill="none" stroke="#d6c4aa" stroke-width="2" stroke-dasharray="7 7" opacity="0.75"/>
    <rect x="586" y="60" width="28" height="510" fill="#c9b598" opacity="0.16"/>
    <path d="M 600 62 L 600 568" stroke="#c7b294" stroke-width="2" stroke-dasharray="3 10" opacity="0.55"/>
    ${dots}
    <rect x="110" y="34" width="108" height="28" rx="5" fill="#e7b3c5" opacity="0.78" transform="rotate(-4 164 48)"/>
    <rect x="916" y="548" width="120" height="28" rx="5" fill="#9eb6a9" opacity="0.72" transform="rotate(3 976 562)"/>
  </g>

  <g filter="url(#rough)">
    <text x="190" y="133" font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, monospace" font-size="31" font-weight="700" fill="#3c2b22" letter-spacing="3">ENGINEERING NOTES</text>
    <path d="M 190 153 C 350 147, 520 160, 690 151" stroke="url(#pink)" stroke-width="12" stroke-linecap="round" fill="none" opacity="0.75"/>

    <!-- left request card -->
    <g transform="rotate(-1.6 300 270)">
      <rect x="188" y="190" width="218" height="198" rx="18" fill="#fffaf0" stroke="#4a3529" stroke-width="5"/>
      <rect x="204" y="207" width="176" height="36" rx="8" fill="#f8e6d2" stroke="#b99578" stroke-width="2"/>
      <text x="292" y="231" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="17" font-weight="700" fill="#5b4031" letter-spacing="1.5">REQUEST</text>
      <circle cx="238" cy="291" r="15" fill="url(#ember)" stroke="#6e402c" stroke-width="3"/>
      <path d="M 270 284 H 374 M 270 303 H 350 M 270 322 H 366" stroke="#8e7460" stroke-width="4" stroke-linecap="round"/>
      <path d="M 222 354 C 260 369, 322 357, 378 365" stroke="#d38a9d" stroke-width="4" stroke-linecap="round" fill="none"/>
      <path d="M 405 290 C 450 274, 466 282, 494 300" stroke="#5f7f96" stroke-width="5" stroke-linecap="round" fill="none"/>
      <path d="M 483 286 L 498 301 L 477 303" stroke="#5f7f96" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    </g>

    <!-- center redis stack -->
    <g transform="rotate(1 600 280)">
      <rect x="438" y="152" width="322" height="278" rx="24" fill="#fff9ed" stroke="#3f2d23" stroke-width="5"/>
      <text x="599" y="190" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="23" font-weight="700" fill="#4b3528" letter-spacing="2">REDIS CACHE</text>
      <rect x="474" y="214" width="250" height="46" rx="12" fill="#f8dce6" stroke="#9d5d75" stroke-width="3"/>
      <rect x="491" y="272" width="216" height="46" rx="12" fill="#f3e3c6" stroke="#9e7a55" stroke-width="3"/>
      <rect x="510" y="330" width="178" height="46" rx="12" fill="#e4eff3" stroke="#587d8f" stroke-width="3"/>
      <circle cx="500" cy="237" r="8" fill="#ca7192"/>
      <circle cx="517" cy="295" r="8" fill="#d99355"/>
      <circle cx="536" cy="353" r="8" fill="#6c99ad"/>
      <path d="M 532 238 H 690 M 540 296 H 670 M 555 354 H 650" stroke="#7f6553" stroke-width="4" stroke-linecap="round" opacity="0.7"/>
      <g transform="rotate(-4 716 238)">
        <rect x="676" y="216" width="68" height="38" rx="10" fill="url(#pink)" stroke="#82465b" stroke-width="3"/>
        <text x="710" y="241" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="16" font-weight="700" fill="#522b39">HIT</text>
      </g>
    </g>

    <!-- right checklist -->
    <g transform="rotate(2 900 265)">
      <rect x="790" y="184" width="214" height="220" rx="18" fill="#fff9ee" stroke="#483429" stroke-width="5"/>
      <text x="898" y="219" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="17" font-weight="700" fill="#543b2e" letter-spacing="1.4">CHECKLIST</text>
      <g stroke="#7d6453" stroke-width="3" fill="none">
        <rect x="814" y="240" width="20" height="20" rx="4"/>
        <path d="M 819 250 L 824 255 L 831 244" stroke="#c76687" stroke-width="4"/>
        <rect x="814" y="279" width="20" height="20" rx="4"/>
        <path d="M 819 289 L 824 294 L 831 283" stroke="#c76687" stroke-width="4"/>
        <rect x="814" y="318" width="20" height="20" rx="4"/>
        <path d="M 819 328 L 824 333 L 831 322" stroke="#d69255" stroke-width="4"/>
        <rect x="814" y="357" width="20" height="20" rx="4"/>
      </g>
      <path d="M 850 250 H 966 M 850 289 H 944 M 850 328 H 956 M 850 367 H 922" stroke="#8d7563" stroke-width="4" stroke-linecap="round"/>
    </g>

    <!-- bottom flow -->
    <g>
      <rect x="196" y="432" width="205" height="62" rx="14" fill="#f7e2c8" stroke="#6a4935" stroke-width="4"/>
      <text x="298" y="471" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="17" font-weight="700" fill="#5c3c2a">GENERATE</text>
      <rect x="498" y="432" width="214" height="62" rx="14" fill="#f5dde6" stroke="#7a4358" stroke-width="4"/>
      <text x="605" y="471" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="17" font-weight="700" fill="#5c2e3e">1200×630 WEBP</text>
      <rect x="820" y="432" width="184" height="62" rx="14" fill="#d9e8e1" stroke="#426559" stroke-width="4"/>
      <text x="912" y="471" text-anchor="middle" font-family="ui-monospace, Menlo, monospace" font-size="17" font-weight="700" fill="#2f5044">FALLBACK</text>
      <path d="M 408 463 C 442 453, 458 458, 482 463" stroke="#6a4935" stroke-width="5" stroke-linecap="round" fill="none"/>
      <path d="M 471 455 L 486 463 L 472 471" stroke="#6a4935" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
      <path d="M 718 463 C 750 452, 772 458, 802 463" stroke="#6a4935" stroke-width="5" stroke-linecap="round" fill="none"/>
      <path d="M 791 455 L 806 463 L 792 471" stroke="#6a4935" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" fill="none"/>
    </g>

    <!-- little sparkles -->
    <g stroke="#c87c99" stroke-width="3" stroke-linecap="round" fill="none">
      <path d="M 760 128 l 0 18 M 751 137 l 18 0"/>
      <path d="M 390 130 l 0 14 M 383 137 l 14 0" stroke="#d48c5e"/>
      <path d="M 1040 430 l 0 16 M 1032 438 l 16 0" stroke="#d48c5e"/>
    </g>
  </g>

  ${petals}
</svg>`;
}

function createRng(seed: string): () => number {
	const digest = createHash("sha256").update(seed).digest();
	let state = digest.readUInt32LE(0) || 1;
	return () => {
		state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
		return state / 0x1_0000_0000;
	};
}

function renderProjectFallbackSvg(seed: string): string {
	const random = createRng(seed);
	const between = (min: number, max: number) => min + random() * (max - min);
	const pick = <T>(items: readonly T[]): T =>
		items[Math.floor(random() * items.length)] ?? items[0];

	const palettes = [
		{ a: "#f4a9cb", b: "#b296ff" },
		{ a: "#ff9ec4", b: "#7fd4ff" },
		{ a: "#c4b5fd", b: "#f9a8d4" },
		{ a: "#f9a8d4", b: "#99f6e4" },
		{ a: "#fda4af", b: "#a5b4fc" },
		{ a: "#f0abfc", b: "#93c5fd" },
		{ a: "#f2b0d8", b: "#98a9ff" },
		{ a: "#f6a5c2", b: "#c599ff" },
	];
	const { a: accentA, b: accentB } = pick(palettes);
	const layout = Math.floor(random() * 3);

	const isoDiamond = (cx: number, cy: number, rx: number, ry: number) =>
		`${cx},${cy - ry} ${cx + rx},${cy} ${cx},${cy + ry} ${cx - rx},${cy}`;
	const isoSide = (
		cx: number,
		cy: number,
		rx: number,
		ry: number,
		depth: number,
	) =>
		[
			`<polygon points="${cx - rx},${cy} ${cx},${cy + ry} ${cx},${cy + ry + depth} ${cx - rx},${cy + depth}" fill="url(#sideLeft)" stroke="${accentA}" stroke-opacity="0.18" stroke-width="1.5"/>`,
			`<polygon points="${cx + rx},${cy} ${cx},${cy + ry} ${cx},${cy + ry + depth} ${cx + rx},${cy + depth}" fill="url(#sideRight)" stroke="${accentA}" stroke-opacity="0.2" stroke-width="1.5"/>`,
		].join("");
	const slab = (
		cx: number,
		cy: number,
		rx: number,
		ry: number,
		depth: number,
		topFill: string,
	) =>
		`${isoSide(cx, cy, rx, ry, depth)}
		<polygon points="${isoDiamond(cx, cy, rx, ry)}" fill="${topFill}" stroke="${accentA}" stroke-opacity="0.48" stroke-width="2"/>
		<polygon points="${isoDiamond(cx, cy - 2, rx * 0.82, ry * 0.8)}" fill="none" stroke="#fff" stroke-opacity="0.2" stroke-width="1.4"/>`;
	const node = (cx: number, cy: number, size: number, fill: string) =>
		`<g>
			<polygon points="${isoDiamond(cx, cy + size * 0.35, size, size * 0.58)}" fill="#090d20" stroke="${accentB}" stroke-opacity="0.45" stroke-width="1.2"/>
			<polygon points="${isoDiamond(cx, cy, size, size * 0.58)}" fill="${fill}" stroke="#fff" stroke-opacity="0.45" stroke-width="1.2"/>
		</g>`;

	const stars = Array.from(
		{ length: 48 + Math.floor(random() * 28) },
		(_, i) => {
			const x = between(10, 1190);
			const y = between(10, 620);
			const r = between(0.6, 2);
			return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(2)}" fill="#ffe6f2" opacity="${(0.22 + (i % 5) * 0.11).toFixed(2)}"/>`;
		},
	).join("");
	const beamAngle = between(-14, 14);
	const beamSpacing = between(120, 170);
	const beamOffset = between(-220, -60);
	const beams = Array.from({ length: 12 }, (_, i) => {
		const x = beamOffset + i * beamSpacing;
		return `<path d="M ${x.toFixed(1)} 630 L ${(x + 360).toFixed(1)} 0" stroke="#9aa6ff" stroke-opacity="0.045" stroke-width="1"/>`;
	}).join("");

	const chartBars = Array.from(
		{ length: 4 + Math.floor(random() * 3) },
		(_, i) => {
			const height = 26 + Math.floor(random() * 66);
			const x = 24 + i * 25;
			return `<rect x="${x}" y="${142 - height}" width="16" height="${height}" rx="5"/>`;
		},
	).join("");
	const chartLine = [0, 1, 2, 3]
		.map((i) => `${152 + i * 28},${(126 - random() * 50).toFixed(1)}`)
		.join(" ");
	const donutDash = (2 * Math.PI * 42 * between(0.42, 0.78)).toFixed(1);
	const progA = Math.round(between(70, 160));
	const progB = Math.round(between(50, 150));

	const leftPanel = (x: number, y: number, skew: number) => `
		<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) skewY(${skew.toFixed(1)})">
			<rect width="252" height="178" rx="20" fill="url(#glass)" stroke="${accentA}" stroke-opacity="0.55" stroke-width="2"/>
			<rect x="18" y="18" width="216" height="24" rx="8" fill="#ffffff" opacity="0.1"/>
			<circle cx="31" cy="30" r="5" fill="${accentA}"/>
			<path d="M 48 30 H ${Math.round(between(140, 200))}" stroke="#ffffff" stroke-opacity="0.32" stroke-width="4" stroke-linecap="round"/>
			<g fill="${accentA}" opacity="0.8">${chartBars}</g>
			<polyline points="${chartLine}" fill="none" stroke="${accentB}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
			<circle cx="${chartLine.split(" ")[2]?.split(",")[0] ?? 208}" cy="108" r="4" fill="#fff" opacity="0.85"/>
		</g>`;

	const rightPanel = (x: number, y: number, skew: number) => `
		<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) skewY(${skew.toFixed(1)})">
			<rect width="286" height="206" rx="22" fill="url(#glass)" stroke="${accentB}" stroke-opacity="0.55" stroke-width="2"/>
			<rect x="20" y="20" width="122" height="26" rx="8" fill="#ffffff" opacity="0.12"/>
			<circle cx="172" cy="92" r="42" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="14"/>
			<circle cx="172" cy="92" r="42" fill="none" stroke="${accentA}" stroke-width="14" stroke-dasharray="${donutDash} 264" stroke-linecap="round" transform="rotate(-90 172 92)"/>
			<circle cx="172" cy="92" r="20" fill="${accentA}" opacity="0.28"/>
			<path d="M 46 76 H ${Math.round(between(88, 120))} M 46 98 H ${Math.round(between(76, 108))} M 46 120 H ${Math.round(between(92, 124))}" stroke="#ffffff" stroke-opacity="0.38" stroke-width="5" stroke-linecap="round"/>
			<rect x="46" y="150" width="194" height="10" rx="5" fill="#ffffff" opacity="0.12"/>
			<rect x="46" y="150" width="${progA}" height="10" rx="5" fill="${accentA}" opacity="0.72"/>
			<rect x="46" y="174" width="194" height="10" rx="5" fill="#ffffff" opacity="0.12"/>
			<rect x="46" y="174" width="${progB}" height="10" rx="5" fill="${accentB}" opacity="0.72"/>
		</g>`;

	const wavePath = `M 22 74 C ${between(36, 60).toFixed(1)} ${between(34, 62).toFixed(1)}, ${between(62, 86).toFixed(1)} ${between(42, 78).toFixed(1)}, 96 52 S ${between(128, 150).toFixed(1)} ${between(30, 54).toFixed(1)}, 166 62 S ${between(196, 212).toFixed(1)} ${between(60, 78).toFixed(1)}, 224 40`;
	const bottomPanel = (x: number, y: number, skew: number) => `
		<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) skewY(${skew.toFixed(1)})">
			<rect width="248" height="112" rx="18" fill="url(#glass)" stroke="${accentA}" stroke-opacity="0.4" stroke-width="1.8"/>
			<path d="${wavePath}" stroke="${accentA}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
			<circle cx="96" cy="52" r="5" fill="#fff"/>
			<circle cx="166" cy="62" r="5" fill="#fff"/>
			<path d="M 22 22 H 114" stroke="#ffffff" stroke-opacity="0.28" stroke-width="5" stroke-linecap="round"/>
		</g>`;

	let core = "";
	let panels = "";
	let flows = "";
	let decorations = "";

	if (layout === 0) {
		const cx = 640 + between(-50, 50);
		const baseY = 386 + between(-20, 20);
		const scale = between(0.9, 1.08);
		core = `
			${slab(cx, baseY, 286 * scale, 142 * scale, 34, "url(#platformDeep)")}
			${slab(cx, baseY - 42 * scale, 228 * scale, 114 * scale, 28, "url(#platform)")}
			${slab(cx, baseY - 82 * scale, 168 * scale, 82 * scale, 24, "url(#platformDeep)")}
			${slab(cx, baseY - 116 * scale, 118 * scale, 57 * scale, 20, "url(#platform)")}
			<g>
				${isoSide(cx, baseY - 146 * scale, 62 * scale, 31 * scale, 34 * scale)}
				<polygon points="${isoDiamond(cx, baseY - 146 * scale, 62 * scale, 31 * scale)}" fill="#ffe1ee" opacity="0.94" stroke="#fff" stroke-opacity="0.75" stroke-width="2"/>
				<polygon points="${isoDiamond(cx, baseY - 154 * scale, 40 * scale, 20 * scale)}" fill="${accentA}" opacity="0.55"/>
				<polygon points="${isoDiamond(cx, baseY - 174 * scale, 32 * scale, 16 * scale)}" fill="#fff" opacity="0.55" stroke="#fff" stroke-opacity="0.75" stroke-width="1.5"/>
			</g>`;
		panels = [
			leftPanel(70 + between(0, 50), 100 + between(0, 50), between(5, 9)),
			rightPanel(790 - between(0, 50), 90 + between(0, 50), between(-9, -5)),
			bottomPanel(150 + between(0, 40), 430 + between(0, 20), between(-7, -4)),
		].join("");
		flows = `
			<g fill="none" stroke-linecap="round">
				<path d="M ${(cx - 300).toFixed(1)} 292 C ${(cx - 220).toFixed(1)} 292, ${(cx - 180).toFixed(1)} 344, ${(cx - 100).toFixed(1)} 370" stroke="${accentA}" stroke-width="2.5" stroke-dasharray="5 8" opacity="0.72"/>
				<path d="M ${(cx + 106).toFixed(1)} 356 C ${(cx + 186).toFixed(1)} 366, ${(cx + 240).toFixed(1)} 326, ${(cx + 300).toFixed(1)} 282" stroke="${accentB}" stroke-width="2.5" stroke-dasharray="5 8" opacity="0.68"/>
				<path d="M ${(cx - 254).toFixed(1)} 478 C ${(cx - 140).toFixed(1)} 544, ${(cx + 72).toFixed(1)} 548, ${(cx + 198).toFixed(1)} 478" stroke="${accentA}" stroke-width="2" opacity="0.35"/>
			</g>`;
		decorations = [
			node(cx - 242 + between(-20, 20), 208 + between(-20, 20), 25, accentA),
			node(cx + 262 + between(-20, 20), 398 + between(-20, 20), 30, accentB),
			node(cx + 222 + between(-20, 20), 496 + between(-20, 20), 20, accentA),
			node(cx - 266 + between(-20, 20), 506 + between(-20, 20), 18, accentB),
			node(cx + 368 + between(-20, 20), 232 + between(-20, 20), 22, accentA),
			node(cx - 424 + between(-20, 20), 342 + between(-20, 20), 19, accentB),
		].join("");
	} else if (layout === 1) {
		const cx = 600 + between(-40, 40);
		const cy = 315 + between(-20, 20);
		const tilt = between(-26, -12);
		const tiltRad = (tilt * Math.PI) / 180;
		const radii = [178, 252, 326].map((r) => r * between(0.9, 1.1));
		const orbits = radii
			.map(
				(rx, i) => `
			<g transform="rotate(${tilt.toFixed(1)} ${cx.toFixed(1)} ${cy.toFixed(1)})">
				<ellipse cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" rx="${rx.toFixed(1)}" ry="${(rx * 0.4).toFixed(1)}" fill="none" stroke="${i % 2 ? accentB : accentA}" stroke-opacity="${(0.52 - i * 0.1).toFixed(2)}" stroke-width="${i === 0 ? 2.4 : 1.6}"${i === 0 ? "" : ' stroke-dasharray="6 10"'}/>
			</g>`,
			)
			.join("");
		const satellites = Array.from({ length: 7 }, (_, i) => {
			const angle = between(0, Math.PI * 2);
			const rx = radii[Math.floor(random() * radii.length)] ?? 252;
			const ex = Math.cos(angle) * rx;
			const ey = Math.sin(angle) * rx * 0.4;
			const x = cx + ex * Math.cos(tiltRad) - ey * Math.sin(tiltRad);
			const y = cy + ex * Math.sin(tiltRad) + ey * Math.cos(tiltRad);
			return node(x, y, 14 + random() * 14, i % 2 ? accentA : accentB);
		}).join("");
		core = `
			${orbits}
			<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="118" fill="url(#coreGlow)"/>
			<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="78" fill="url(#platform)" stroke="#fff" stroke-opacity="0.55" stroke-width="2"/>
			<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="56" fill="#0b1024" opacity="0.88" stroke="${accentA}" stroke-opacity="0.5" stroke-width="2"/>
			<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="34" fill="url(#platform)" opacity="0.95"/>
			<polygon points="${isoDiamond(cx, cy, 26, 15)}" fill="#fff" opacity="0.75"/>
			${satellites}`;
		panels = [
			leftPanel(64 + between(0, 40), 84 + between(0, 40), between(4, 8)),
			rightPanel(824 - between(0, 40), 322 + between(0, 30), between(-9, -5)),
			bottomPanel(
				438 + between(-30, 30),
				444 + between(0, 16),
				between(-7, -4),
			),
		].join("");
		flows = `
			<g fill="none" stroke-linecap="round">
				<path d="M 318 250 C 400 210, 460 218, 528 ${(cy - 56).toFixed(1)}" stroke="${accentA}" stroke-width="2.5" stroke-dasharray="5 8" opacity="0.7"/>
				<path d="M 690 ${(cy + 42).toFixed(1)} C 760 380, 810 390, 860 356" stroke="${accentB}" stroke-width="2.5" stroke-dasharray="5 8" opacity="0.65"/>
				<path d="M ${(cx - 300).toFixed(1)} 462 C ${(cx - 160).toFixed(1)} 560, ${(cx + 170).toFixed(1)} 560, ${(cx + 316).toFixed(1)} 456" stroke="${accentA}" stroke-width="2" opacity="0.32"/>
			</g>`;
		decorations = [
			node(cx - 190 + between(-30, 30), 120 + between(-20, 20), 22, accentB),
			node(cx + 250 + between(-30, 30), 160 + between(-20, 20), 26, accentA),
			node(cx - 330 + between(-20, 20), 450 + between(-20, 20), 20, accentB),
			node(cx + 320 + between(-20, 20), 500 + between(-20, 20), 18, accentA),
			node(cx + 80 + between(-30, 30), 82 + between(-10, 10), 16, accentA),
		].join("");
	} else {
		const cx = 628 + between(-32, 32);
		const cy = 318 + between(-18, 18);
		const blocks = [
			[-196, 14, 92, 46, 58],
			[-22, -34, 128, 64, 92],
			[176, 10, 100, 50, 70],
			[-108, 122, 108, 54, 60],
			[96, 126, 122, 61, 84],
			[278, 116, 86, 43, 48],
			[-292, 98, 78, 39, 44],
		]
			.map(([dx, dy, rx, ry, depth]) => ({
				x: cx + dx * between(0.9, 1.08),
				y: cy + dy * between(0.9, 1.08),
				rx: rx * between(0.88, 1.1),
				ry: ry * between(0.88, 1.1),
				depth: depth * between(0.85, 1.1),
			}))
			.sort((a, b) => a.y - b.y);
		const blockSvg = blocks
			.map((block, i) => {
				const fill = i % 2 === 0 ? "url(#platformDeep)" : "url(#platform)";
				const cap =
					i % 3 === 0
						? `<polygon points="${isoDiamond(block.x, block.y - 4, block.rx * 0.42, block.ry * 0.42)}" fill="${accentA}" opacity="0.72" stroke="#fff" stroke-opacity="0.45" stroke-width="1.2"/>`
						: "";
				return `${slab(block.x, block.y, block.rx, block.ry, block.depth, fill)}${cap}`;
			})
			.join("");
		const centerBlock = blocks.reduce((best, block) =>
			Math.abs(block.y - cy) < Math.abs(best.y - cy) ? block : best,
		);
		const tower = `
			${isoSide(centerBlock.x, centerBlock.y - centerBlock.depth - 34, 48, 24, 42)}
			<polygon points="${isoDiamond(centerBlock.x, centerBlock.y - centerBlock.depth - 34, 48, 24)}" fill="#ffe1ee" opacity="0.92" stroke="#fff" stroke-opacity="0.75" stroke-width="2"/>
			<polygon points="${isoDiamond(centerBlock.x, centerBlock.y - centerBlock.depth - 64, 26, 13)}" fill="${accentA}" opacity="0.65"/>`;
		const connections = blocks
			.slice(0, -1)
			.map((block, i) => {
				const next = blocks[i + 1];
				if (!next) return "";
				return `<path d="M ${block.x.toFixed(1)} ${(block.y + 6).toFixed(1)} L ${next.x.toFixed(1)} ${(next.y + 6).toFixed(1)}" stroke="${i % 2 ? accentB : accentA}" stroke-width="1.8" stroke-dasharray="4 8" opacity="0.45"/>`;
			})
			.join("");
		core = `${connections}${blockSvg}${tower}`;
		panels = [
			leftPanel(64 + between(0, 30), 78 + between(0, 30), between(5, 8)),
			rightPanel(838 - between(0, 30), 108 + between(0, 30), between(-9, -6)),
			bottomPanel(
				470 + between(-30, 30),
				456 + between(0, 18),
				between(-6, -4),
			),
		].join("");
		flows = `
			<g fill="none" stroke-linecap="round">
				<path d="M 316 260 C 400 240, 470 250, 546 288" stroke="${accentA}" stroke-width="2.4" stroke-dasharray="5 8" opacity="0.65"/>
				<path d="M 760 338 C 820 340, 870 310, 902 274" stroke="${accentB}" stroke-width="2.4" stroke-dasharray="5 8" opacity="0.6"/>
				<path d="M 286 432 C 400 526, 790 526, 930 430" stroke="${accentA}" stroke-width="2" opacity="0.3"/>
			</g>`;
		decorations = [
			node(408 + between(-30, 30), 168 + between(-20, 20), 24, accentA),
			node(878 + between(-30, 30), 430 + between(-20, 20), 28, accentB),
			node(352 + between(-20, 20), 488 + between(-20, 20), 18, accentB),
			node(1004 + between(-20, 20), 260 + between(-20, 20), 20, accentA),
			node(236 + between(-20, 20), 330 + between(-20, 20), 17, accentA),
			node(740 + between(-20, 20), 128 + between(-20, 20), 16, accentB),
		].join("");
	}

	const sparkles = `
		<g stroke="#fff" stroke-linecap="round" opacity="0.72">
			<path d="M ${between(720, 840).toFixed(1)} ${between(110, 140).toFixed(1)} l 0 18 M ${between(750, 820).toFixed(1)} ${between(120, 140).toFixed(1)} l 18 0" stroke="${accentA}" stroke-width="2.4"/>
			<path d="M ${between(300, 360).toFixed(1)} ${between(104, 128).toFixed(1)} l 0 14 M ${between(330, 380).toFixed(1)} ${between(112, 136).toFixed(1)} l 14 0" stroke="${accentB}" stroke-width="2.2"/>
			<path d="M ${between(1040, 1110).toFixed(1)} ${between(400, 450).toFixed(1)} l 0 16 M ${between(1070, 1120).toFixed(1)} ${between(408, 458).toFixed(1)} l 16 0" stroke="${accentA}" stroke-width="2"/>
		</g>`;

	return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#060916"/>
      <stop offset="48%" stop-color="#0e1530"/>
      <stop offset="100%" stop-color="#211436"/>
    </linearGradient>
    <radialGradient id="glowA" cx="72%" cy="16%" r="52%">
      <stop offset="0%" stop-color="${accentA}" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="${accentA}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="glowB" cx="16%" cy="88%" r="48%">
      <stop offset="0%" stop-color="${accentB}" stop-opacity="0.3"/>
      <stop offset="100%" stop-color="${accentB}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="coreGlow" cx="50%" cy="50%" r="50%">
      <stop offset="0%" stop-color="${accentA}" stop-opacity="0.58"/>
      <stop offset="100%" stop-color="${accentA}" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="platform" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffd5e5" stop-opacity="0.88"/>
      <stop offset="55%" stop-color="${accentA}" stop-opacity="0.62"/>
      <stop offset="100%" stop-color="${accentB}" stop-opacity="0.38"/>
    </linearGradient>
    <linearGradient id="platformDeep" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#1b2548" stop-opacity="0.96"/>
      <stop offset="100%" stop-color="#0d1228" stop-opacity="0.96"/>
    </linearGradient>
    <linearGradient id="sideLeft" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#22305c"/>
      <stop offset="100%" stop-color="#0b1024"/>
    </linearGradient>
    <linearGradient id="sideRight" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#182142"/>
      <stop offset="100%" stop-color="#070b1a"/>
    </linearGradient>
    <linearGradient id="glass" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#ffffff" stop-opacity="0.13"/>
      <stop offset="100%" stop-color="#8e7dff" stop-opacity="0.08"/>
    </linearGradient>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect width="1200" height="630" fill="url(#glowA)"/>
  <rect width="1200" height="630" fill="url(#glowB)"/>
  <g transform="rotate(${beamAngle.toFixed(1)} 600 315)" opacity="0.85">${beams}</g>
  ${stars}
  <ellipse cx="${(600 + between(-40, 40)).toFixed(1)}" cy="500" rx="${between(240, 340).toFixed(1)}" ry="${between(70, 96).toFixed(1)}" fill="${accentA}" opacity="0.12"/>
  <ellipse cx="${(600 + between(-40, 40)).toFixed(1)}" cy="500" rx="${between(160, 230).toFixed(1)}" ry="${between(42, 58).toFixed(1)}" fill="${accentB}" opacity="0.12"/>
  ${core}
  ${panels}
  ${flows}
  ${decorations}
  ${sparkles}
  <rect x="1" y="1" width="1198" height="628" rx="0" fill="none" stroke="#ffffff" stroke-opacity="0.05" stroke-width="2"/>
</svg>`;
}

export async function renderFallbackCover(
	slug: string,
	variant: "blog" | "project" = "blog",
	seed?: string,
): Promise<Buffer> {
	const material = seed ? `${slug}\n${seed}` : slug;
	const hash = createHash("sha256").update(material).digest("hex");
	const svg =
		variant === "project"
			? renderProjectFallbackSvg(material)
			: renderBlogFallbackSvg(hash);
	return sharp(Buffer.from(svg)).webp({ quality: 82 }).toBuffer();
}

async function generateViaImglink(prompt: string): Promise<Buffer> {
	const cacheKey = imglinkCacheKey(prompt);
	const cached = await cacheGetBuffer(cacheKey);
	if (cached) {
		console.info("[cover] imglink cache hit", {
			keyPrefix: cacheKey.slice(0, 32),
			bytes: cached.length,
		});
		return cached;
	}

	if (await cacheGetJson<boolean>(IMGLINK_COOLDOWN_KEY)) {
		throw new Error("imglink.ai cooldown active");
	}

	const apiKey = process.env.IMGLINK_API_KEY || "anonymous";
	const url = new URL(IMGLINK_ENDPOINT);
	url.searchParams.set("prompt", prompt);
	url.searchParams.set("width", String(IMGLINK_WIDTH));
	url.searchParams.set("height", String(IMGLINK_HEIGHT));
	url.searchParams.set("version", IMGLINK_VERSION);
	url.searchParams.set("model", IMGLINK_MODEL);
	url.searchParams.set("key", apiKey);

	const response = await fetch(url, {
		signal: AbortSignal.timeout(45_000),
	});
	if (!response.ok) {
		if (response.status === 429) {
			await cacheSetJson(IMGLINK_COOLDOWN_KEY, true, IMGLINK_COOLDOWN_SECONDS);
		}
		// 不打印完整 URL，避免泄漏查询参数中的 key
		throw new Error(
			`imglink.ai failed: ${response.status} ${response.statusText}`,
		);
	}
	const source = Buffer.from(await response.arrayBuffer());
	const webp = await sharp(source)
		.resize(IMGLINK_WIDTH, IMGLINK_HEIGHT, { fit: "cover" })
		.webp({ quality: 82 })
		.toBuffer();
	await cacheSetBuffer(cacheKey, webp, IMGLINK_CACHE_TTL_SECONDS);
	return webp;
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
		const buffer = await renderFallbackCover(input.slug, "blog", prompt);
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
		const buffer = await renderFallbackCover(input.slug, "project", prompt);
		return { buffer, source: "fallback", prompt, promptHash, promptSource };
	}
}
