import { describe, expect, test } from "@rstest/core";
import {
	LOCALE_PREFERENCE_COOKIE,
	resolveAutoLocaleRedirect,
	resolveLocaleFromHeaders,
} from "#/lib/locale-auto";

function documentRequest(
	path: string,
	headers: Record<string, string> = {},
	method = "GET",
): Request {
	return new Request(`https://dam.luhanxin.com${path}`, {
		method,
		headers: {
			"sec-fetch-dest": "document",
			accept: "text/html",
			...headers,
		},
	});
}

describe("resolveLocaleFromHeaders", () => {
	test("显式偏好 cookie 优先于地区与浏览器语言", () => {
		const headers = new Headers({
			cookie: `${LOCALE_PREFERENCE_COOKIE}=zh-CN`,
			"x-vercel-ip-country": "US",
			"accept-language": "en-US,en;q=0.9",
		});
		expect(resolveLocaleFromHeaders(headers)).toEqual({
			locale: "zh-CN",
			source: "explicit-cookie",
		});
	});

	test("兼容 Paraglide 的 PARAGLIDE_LOCALE cookie", () => {
		const headers = new Headers({
			cookie: "PARAGLIDE_LOCALE=en; other=1",
			"x-vercel-ip-country": "CN",
		});
		expect(resolveLocaleFromHeaders(headers)).toEqual({
			locale: "en",
			source: "explicit-cookie",
		});
	});

	test("按地区头判定中文圈与其他国家", () => {
		for (const country of ["CN", "HK", "TW", "MO", "cn"]) {
			expect(
				resolveLocaleFromHeaders(
					new Headers({ "x-vercel-ip-country": country }),
				).locale,
			).toBe("zh-CN");
		}
		for (const country of ["US", "JP", "DE", "SG"]) {
			expect(
				resolveLocaleFromHeaders(new Headers({ "cf-ipcountry": country }))
					.locale,
			).toBe("en");
		}
	});

	test("未知国家代码回退到 Accept-Language", () => {
		const result = resolveLocaleFromHeaders(
			new Headers({
				"x-vercel-ip-country": "XX",
				"accept-language": "en-US,en;q=0.9",
			}),
		);
		expect(result).toEqual({ locale: "en", source: "accept-language" });
	});

	test("Accept-Language 按 q 值排序并归一 zh / zh-* 到 zh-CN", () => {
		expect(
			resolveLocaleFromHeaders(
				new Headers({ "accept-language": "fr;q=0.9,zh-TW;q=1.0,en;q=0.8" }),
			),
		).toEqual({ locale: "zh-CN", source: "accept-language" });
		expect(
			resolveLocaleFromHeaders(
				new Headers({ "accept-language": "zh;q=0.5,en-US;q=0.9" }),
			),
		).toEqual({ locale: "en", source: "accept-language" });
	});

	test("无可用信号时返回 null，不强制重定向", () => {
		expect(resolveLocaleFromHeaders(new Headers())).toEqual({
			locale: null,
			source: "no-signal",
		});
		expect(
			resolveLocaleFromHeaders(
				new Headers({ "accept-language": "ja,fr;q=0.8" }),
			).locale,
		).toBeNull();
	});
});

describe("resolveAutoLocaleRedirect", () => {
	test("海外地区访问无前缀页面时 307 到英文，保留 query 与 hash", () => {
		const response = resolveAutoLocaleRedirect(
			documentRequest("/about?from=test#faq", {
				"x-vercel-ip-country": "US",
			}),
		);
		expect(response?.status).toBe(307);
		expect(response?.headers.get("location")).toBe(
			"https://dam.luhanxin.com/en/about?from=test#faq",
		);
		expect(response?.headers.get("cache-control")).toBe("private, no-store");
		expect(response?.headers.get("vary")).toContain("Accept-Language");
		expect(response?.headers.get("vary")).toContain("x-vercel-ip-country");
	});

	test("中文地区访问首页不重定向", () => {
		expect(
			resolveAutoLocaleRedirect(
				documentRequest("/", { "x-vercel-ip-country": "CN" }),
			),
		).toBeNull();
	});

	test("地区为英文但用户手动选择中文时不重定向", () => {
		expect(
			resolveAutoLocaleRedirect(
				documentRequest("/", {
					"x-vercel-ip-country": "US",
					cookie: `${LOCALE_PREFERENCE_COOKIE}=zh-CN`,
				}),
			),
		).toBeNull();
	});

	test("已有显式语言前缀时交给 Paraglide 处理", () => {
		expect(
			resolveAutoLocaleRedirect(
				documentRequest("/en/about", { "x-vercel-ip-country": "CN" }),
			),
		).toBeNull();
		expect(
			resolveAutoLocaleRedirect(
				documentRequest("/zh-CN/about", { "x-vercel-ip-country": "US" }),
			),
		).toBeNull();
	});

	test("非文档请求、API 与静态文件不重定向", () => {
		expect(
			resolveAutoLocaleRedirect(
				documentRequest("/", { "x-vercel-ip-country": "US" }, "POST"),
			),
		).toBeNull();
		expect(
			resolveAutoLocaleRedirect(
				new Request("https://dam.luhanxin.com/", {
					headers: {
						"x-vercel-ip-country": "US",
						"sec-fetch-dest": "empty",
					},
				}),
			),
		).toBeNull();
		for (const path of [
			"/api/github",
			"/robots.txt",
			"/sitemap.xml",
			"/manifest.webmanifest",
		]) {
			expect(
				resolveAutoLocaleRedirect(
					documentRequest(path, { "x-vercel-ip-country": "US" }),
				),
			).toBeNull();
		}
	});

	test("搜索引擎与 AI 爬虫不重定向，保持 URL 原样", () => {
		expect(
			resolveAutoLocaleRedirect(
				documentRequest("/", {
					"x-vercel-ip-country": "US",
					"user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)",
				}),
			),
		).toBeNull();
	});

	test("缺少地区头时回退 Accept-Language；无信号则不重定向", () => {
		expect(
			resolveAutoLocaleRedirect(
				documentRequest("/", { "accept-language": "en-US,en;q=0.9" }),
			)?.headers.get("location"),
		).toBe("https://dam.luhanxin.com/en/");
		expect(resolveAutoLocaleRedirect(documentRequest("/"))).toBeNull();
	});
});
