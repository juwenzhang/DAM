import {
	baseLocale,
	type Locale,
	localizeUrl,
	toLocale,
} from "#/paraglide/runtime";

/**
 * 用户手动切换语言后写入的偏好 cookie。
 * 优先级高于地区与浏览器语言，避免下次访问被自动判定覆盖。
 */
export const LOCALE_PREFERENCE_COOKIE = "dam-locale";

/** 常见 CDN / 反代注入的国家地区头（Vercel、Cloudflare、自定义反代） */
const GEO_COUNTRY_HEADERS = [
	"x-vercel-ip-country",
	"cf-ipcountry",
	"x-country-code",
	"x-geo-country",
] as const;

/** 使用简体中文的国家/地区；其余地区按英文处理 */
const CHINESE_LOCALE_COUNTRIES = new Set(["CN", "HK", "TW", "MO"]);
const UNKNOWN_COUNTRY_CODES = new Set(["XX", "T1"]);
const COUNTRY_CODE = /^[A-Z]{2}$/;

/** 搜索引擎与 AI 爬虫按 URL 原样抓取，避免自动重定向打乱 SEO 语言分流 */
const BOT_UA =
	/bot|spider|crawler|slurp|baiduspider|yandex|facebookexternalhit|anthropic-ai|perplexitybot|oai-searchbot/i;

export type LocaleSource =
	| "explicit-cookie"
	| "geo"
	| "accept-language"
	| "no-signal";

export interface AutoLocaleResult {
	locale: Locale | null;
	source: LocaleSource;
}

/** 解析 Accept-Language 中 q 值最高的受支持语言，zh / zh-* 归一到 zh-CN */
function localeFromAcceptLanguage(header: string): Locale | undefined {
	const candidates = header
		.split(",")
		.map((entry, index) => {
			const [tag = "", ...params] = entry.split(";").map((part) => part.trim());
			const qParam = params.find((param) => /^q\s*=/i.test(param));
			const q = qParam ? Number(qParam.replace(/^q\s*=\s*/i, "")) : 1;
			return { tag: tag.toLowerCase(), q: Number.isFinite(q) ? q : 0, index };
		})
		.filter((item) => item.q > 0)
		.sort((a, b) => b.q - a.q || a.index - b.index);

	for (const { tag } of candidates) {
		const primary = tag.split("-")[0];
		if (primary === "zh" || primary === "cmn") return "zh-CN";
		if (primary === "en") return "en";
	}
	return undefined;
}

function countryFromHeaders(headers: Headers): string | undefined {
	for (const name of GEO_COUNTRY_HEADERS) {
		const raw = headers.get(name)?.trim().toUpperCase();
		if (!raw || UNKNOWN_COUNTRY_CODES.has(raw)) continue;
		if (COUNTRY_CODE.test(raw)) return raw;
	}
	return undefined;
}

/**
 * 按优先级判定请求的语言：
 * 1. 用户显式选择（dam-locale / PARAGLIDE_LOCALE cookie）
 * 2. CDN 注入的国家地区头
 * 3. Accept-Language（地区头缺失时）
 * 4. 无任何信号时返回 null，保留 baseLocale，不重定向
 */
export function resolveLocaleFromHeaders(headers: Headers): AutoLocaleResult {
	const cookieHeader = headers.get("cookie");
	if (cookieHeader) {
		for (const part of cookieHeader.split(";")) {
			const [name, ...rest] = part.trim().split("=");
			if (name !== LOCALE_PREFERENCE_COOKIE && name !== "PARAGLIDE_LOCALE") {
				continue;
			}
			const locale = toLocale(rest.join("=").trim());
			if (locale) return { locale, source: "explicit-cookie" };
		}
	}

	const country = countryFromHeaders(headers);
	if (country) {
		return {
			locale: CHINESE_LOCALE_COUNTRIES.has(country) ? "zh-CN" : "en",
			source: "geo",
		};
	}

	const acceptLanguage = headers.get("accept-language");
	if (acceptLanguage) {
		const locale = localeFromAcceptLanguage(acceptLanguage);
		if (locale) return { locale, source: "accept-language" };
	}

	return { locale: null, source: "no-signal" };
}

function isDocumentRequest(request: Request): boolean {
	if (request.method !== "GET" && request.method !== "HEAD") return false;
	const dest = request.headers.get("sec-fetch-dest");
	if (dest !== null) return dest === "document";
	const accept = request.headers.get("accept") ?? "";
	return accept.includes("text/html");
}

/** 仅对无显式语言前缀的页面路径生效；API、静态文件与带前缀 URL 交给原流程 */
function isAutoDetectEligiblePath(pathname: string): boolean {
	if (pathname === "/api" || pathname.startsWith("/api/")) return false;
	if (/\.[a-z0-9]+$/i.test(pathname)) return false;
	const firstSegment = pathname.split("/").filter(Boolean)[0];
	return !firstSegment || toLocale(firstSegment) === undefined;
}

/**
 * 为首次访问且无语言前缀的页面请求生成 307 重定向。
 * 只处理 HTML 文档请求，不影响 Server Functions、API、静态资源与爬虫。
 */
export function resolveAutoLocaleRedirect(request: Request): Response | null {
	if (!isDocumentRequest(request)) return null;
	if (BOT_UA.test(request.headers.get("user-agent") ?? "")) return null;

	const url = new URL(request.url);
	if (!isAutoDetectEligiblePath(url.pathname)) return null;

	const { locale } = resolveLocaleFromHeaders(request.headers);
	if (!locale || locale === baseLocale) return null;

	const redirectUrl = localizeUrl(url, { locale });
	if (redirectUrl.href === url.href) return null;

	return new Response(null, {
		status: 307,
		headers: {
			Location: redirectUrl.href,
			Vary: ["Accept-Language", "Cookie", ...GEO_COUNTRY_HEADERS].join(", "),
			"Cache-Control": "private, no-store",
		},
	});
}
