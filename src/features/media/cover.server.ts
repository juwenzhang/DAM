import { createHash } from "node:crypto";
import sharp from "sharp";
import {
	cacheGetBuffer,
	cacheGetJson,
	cacheSetBuffer,
	cacheSetJson,
} from "#/features/media/redis.server";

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

function isoDiamond(cx: number, cy: number, rx: number, ry: number): string {
	return `${cx},${cy - ry} ${cx + rx},${cy} ${cx},${cy + ry} ${cx - rx},${cy}`;
}

function renderProjectFallbackSvg(hash: string): string {
	const offsets = [0, 1, 2].map((i) => seededInt(hash, i * 2 + 1, 16));
	const accentPairs = [
		["#f4a9cb", "#b296ff"],
		["#f2b0d8", "#98a9ff"],
		["#f6a5c2", "#c599ff"],
	];
	const [accentA, accentB] =
		accentPairs[seededInt(hash, 6, accentPairs.length)];
	const stars = Array.from({ length: 64 }, (_, i) => {
		const x = seededInt(hash, (i * 3) % 16, 1160) + 20;
		const y = seededInt(hash, (i * 3 + 2) % 16, 580) + 20;
		const r = 0.7 + ((i + offsets[0]) % 3) * 0.7;
		return `<circle cx="${x}" cy="${y}" r="${r}" fill="#ffe6f2" opacity="${0.25 + (i % 5) * 0.1}"/>`;
	}).join("");
	const beams = Array.from({ length: 10 }, (_, i) => {
		const x = -160 + i * 150;
		return `<path d="M ${x} 630 L ${x + 360} 0" stroke="#9aa6ff" stroke-opacity="0.055" stroke-width="1"/>`;
	}).join("");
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

	const leftPanel = `
		<g transform="translate(${96 + offsets[0] * 2} ${120 + offsets[1] * 2}) skewY(7)">
			<rect width="252" height="178" rx="20" fill="url(#glass)" stroke="${accentA}" stroke-opacity="0.55" stroke-width="2"/>
			<rect x="18" y="18" width="216" height="24" rx="8" fill="#ffffff" opacity="0.1"/>
			<circle cx="31" cy="30" r="5" fill="${accentA}"/>
			<path d="M 48 30 H 182" stroke="#ffffff" stroke-opacity="0.32" stroke-width="4" stroke-linecap="round"/>
			<g fill="${accentA}" opacity="0.8">
				<rect x="24" y="122" width="18" height="34" rx="5"/>
				<rect x="52" y="100" width="18" height="56" rx="5"/>
				<rect x="80" y="112" width="18" height="44" rx="5"/>
				<rect x="108" y="82" width="18" height="74" rx="5"/>
			</g>
			<path d="M 152 136 C 170 104, 186 96, 204 112 S 226 122, 238 92" stroke="${accentB}" stroke-width="3" fill="none" stroke-linecap="round"/>
			<circle cx="204" cy="112" r="4" fill="#fff" opacity="0.85"/>
		</g>`;

	const rightPanel = `
		<g transform="translate(${820 - offsets[2]} ${104 + offsets[0]}) skewY(-8)">
			<rect width="286" height="206" rx="22" fill="url(#glass)" stroke="${accentB}" stroke-opacity="0.55" stroke-width="2"/>
			<rect x="20" y="20" width="122" height="26" rx="8" fill="#ffffff" opacity="0.12"/>
			<circle cx="172" cy="92" r="42" fill="none" stroke="#ffffff" stroke-opacity="0.12" stroke-width="14"/>
			<circle cx="172" cy="92" r="42" fill="none" stroke="${accentA}" stroke-width="14" stroke-dasharray="175 264" stroke-linecap="round" transform="rotate(-90 172 92)"/>
			<circle cx="172" cy="92" r="20" fill="${accentA}" opacity="0.28"/>
			<path d="M 46 76 H 112 M 46 98 H 96 M 46 120 H 116" stroke="#ffffff" stroke-opacity="0.38" stroke-width="5" stroke-linecap="round"/>
			<rect x="46" y="150" width="194" height="10" rx="5" fill="#ffffff" opacity="0.12"/>
			<rect x="46" y="150" width="128" height="10" rx="5" fill="${accentA}" opacity="0.72"/>
			<rect x="46" y="174" width="194" height="10" rx="5" fill="#ffffff" opacity="0.12"/>
			<rect x="46" y="174" width="82" height="10" rx="5" fill="${accentB}" opacity="0.72"/>
		</g>`;

	const bottomPanel = `
		<g transform="translate(${150 + offsets[1]} 438) skewY(-6)">
			<rect width="248" height="112" rx="18" fill="url(#glass)" stroke="${accentA}" stroke-opacity="0.4" stroke-width="1.8"/>
			<path d="M 22 74 C 48 44, 72 78, 96 52 S 142 34, 166 62 S 204 72, 224 40" stroke="${accentA}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
			<circle cx="96" cy="52" r="5" fill="#fff"/>
			<circle cx="166" cy="62" r="5" fill="#fff"/>
			<path d="M 22 22 H 114" stroke="#ffffff" stroke-opacity="0.28" stroke-width="5" stroke-linecap="round"/>
		</g>`;

	return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#070a18"/>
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
  <g transform="rotate(-8 600 315)" opacity="0.85">${beams}</g>
  ${stars}

  <ellipse cx="650" cy="500" rx="330" ry="90" fill="${accentA}" opacity="0.12"/>
  <ellipse cx="650" cy="500" rx="220" ry="54" fill="${accentB}" opacity="0.12"/>

  <!-- stacked isometric platforms -->
  ${slab(652, 392, 286, 142, 34, "url(#platformDeep)")}
  ${slab(652, 350, 228, 114, 28, "url(#platform)")}
  ${slab(652, 310, 168, 82, 24, "url(#platformDeep)")}
  ${slab(652, 276, 118, 57, 20, "url(#platform)")}

  <!-- glowing core cube -->
  <g>
    ${isoSide(652, 246, 62, 31, 34)}
    <polygon points="${isoDiamond(652, 246, 62, 31)}" fill="#ffe1ee" opacity="0.94" stroke="#fff" stroke-opacity="0.75" stroke-width="2"/>
    <polygon points="${isoDiamond(652, 238, 40, 20)}" fill="${accentA}" opacity="0.55"/>
    <polygon points="${isoDiamond(652, 218, 32, 16)}" fill="#fff" opacity="0.55" stroke="#fff" stroke-opacity="0.75" stroke-width="1.5"/>
  </g>

  <!-- floating glass UI panels -->
  ${leftPanel}
  ${rightPanel}
  ${bottomPanel}

  <!-- data flow curves -->
  <g fill="none" stroke-linecap="round">
    <path d="M 352 292 C 430 292, 470 344, 548 370" stroke="${accentA}" stroke-width="2.5" stroke-dasharray="5 8" opacity="0.72"/>
    <path d="M 758 356 C 838 366, 892 326, 952 282" stroke="${accentB}" stroke-width="2.5" stroke-dasharray="5 8" opacity="0.68"/>
    <path d="M 398 478 C 512 544, 724 548, 850 478" stroke="${accentA}" stroke-width="2" opacity="0.35"/>
  </g>

  <!-- floating isometric nodes -->
  ${node(410, 208, 25, accentA)}
  ${node(914, 398, 30, accentB)}
  ${node(874, 496, 20, accentA)}
  ${node(386, 506, 18, accentB)}
  ${node(1018, 232, 22, accentA)}
  ${node(226, 342, 19, accentB)}

  <!-- light beams/sparkles -->
  <g stroke="#fff" stroke-linecap="round" opacity="0.72">
    <path d="M 768 128 l 0 18 M 759 137 l 18 0" stroke="${accentA}" stroke-width="2.4"/>
    <path d="M 328 116 l 0 14 M 321 123 l 14 0" stroke="${accentB}" stroke-width="2.2"/>
    <path d="M 1090 420 l 0 16 M 1082 428 l 16 0" stroke="${accentA}" stroke-width="2"/>
  </g>
  <rect x="1" y="1" width="1198" height="628" rx="0" fill="none" stroke="#ffffff" stroke-opacity="0.05" stroke-width="2"/>
</svg>`;
}

export async function renderFallbackCover(
	slug: string,
	variant: "blog" | "project" = "blog",
): Promise<Buffer> {
	const hash = createHash("sha256").update(slug).digest("hex");
	const svg =
		variant === "project"
			? renderProjectFallbackSvg(hash)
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
