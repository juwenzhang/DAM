import { imagekitUrl } from "@dam/domain/media/imagekit-paths";
import type { SiteProfileData } from "@dam/domain/site/profile";
import type { AnyRouteMatch } from "@tanstack/react-router";
import { PROFILE } from "#/modules/site/seed/profile.seed";
import { m } from "#/paraglide/messages";
import { getLocale, localizeUrl } from "#/paraglide/runtime";

/**
 * 全站 SEO / GEO 工具：
 * - 统一生成 title / description / canonical / Open Graph / Twitter Card
 * - 统一生成 Schema.org JSON-LD（Person / WebSite / BlogPosting / BreadcrumbList 等）
 * - SITE_URL 优先读取 VITE_SITE_URL（.env.local / Vercel 环境变量），
 *   未配置时回退到站点默认域名，保证 canonical / og:image 永远是绝对 URL。
 */

const rawSiteUrl =
	(import.meta.env as { VITE_SITE_URL?: string } | undefined)?.VITE_SITE_URL ||
	"https://dam.luhanxin.com";

export const SITE_URL = rawSiteUrl.replace(/\/+$/, "");
export const SITE_NAME = "DAM";
export const SITE_LOCALE = "zh_CN";
export const DEFAULT_OG_IMAGE = imagekitUrl("dam-site/og.webp");

export function absoluteUrl(path: string): string {
	if (/^https?:\/\//i.test(path)) return path;
	return `${SITE_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

type JsonLdValue =
	| string
	| number
	| boolean
	| null
	| undefined
	| JsonLdValue[]
	| { [key: string]: JsonLdValue };

export type JsonLd = { [key: string]: JsonLdValue };

type RouteHead = {
	meta: NonNullable<AnyRouteMatch["meta"]>;
	links?: NonNullable<AnyRouteMatch["links"]>;
	scripts?: NonNullable<AnyRouteMatch["scripts"]>;
};

export interface PageHeadOptions {
	title: string;
	description: string;
	/** 站内路径，例如 /blog/hello-world（会拼成绝对 canonical） */
	path: string;
	image?: string;
	imageAlt?: string;
	type?: "website" | "article" | "profile";
	noIndex?: boolean;
	/** 文章类页面的专属 meta */
	article?: {
		publishedTime?: string;
		modifiedTime?: string;
		section?: string;
		author?: string;
	};
	jsonLd?: JsonLd[];
	/** 父级布局路由可传 false，把 canonical 留给具体子路由，避免重复 canonical */
	canonical?: boolean;
}

/** 生成单个页面的完整 head（meta + canonical + JSON-LD） */
export function pageHead({
	title,
	description,
	path,
	image = DEFAULT_OG_IMAGE,
	imageAlt = m.seo_og_image_alt(),
	type = "website",
	noIndex = false,
	article,
	jsonLd = [],
	canonical = true,
}: PageHeadOptions): RouteHead {
	const locale = getLocale();
	const url = localizeUrl(absoluteUrl(path), { locale }).href;
	const imageUrl = absoluteUrl(image);
	const ogLocale = locale === "en" ? "en_US" : SITE_LOCALE;

	const meta: NonNullable<AnyRouteMatch["meta"]> = [
		{ title },
		{ name: "description", content: description },
		{
			name: "robots",
			content: noIndex
				? "noindex, follow"
				: "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1",
		},

		// Open Graph：Facebook / LinkedIn / Discord / Slack / 微信等分享卡片
		{ property: "og:type", content: type },
		{ property: "og:site_name", content: SITE_NAME },
		{ property: "og:locale", content: ogLocale },
		{ property: "og:title", content: title },
		{ property: "og:description", content: description },
		{ property: "og:url", content: url },
		{ property: "og:image", content: imageUrl },
		{ property: "og:image:width", content: "1200" },
		{ property: "og:image:height", content: "630" },
		{ property: "og:image:alt", content: imageAlt },

		// Twitter / X Card
		{ name: "twitter:card", content: "summary_large_image" },
		{ name: "twitter:title", content: title },
		{ name: "twitter:description", content: description },
		{ name: "twitter:image", content: imageUrl },
		{ name: "twitter:image:alt", content: imageAlt },
	];

	if (article) {
		if (article.publishedTime) {
			meta.push({
				property: "article:published_time",
				content: article.publishedTime,
			});
		}
		if (article.modifiedTime) {
			meta.push({
				property: "article:modified_time",
				content: article.modifiedTime,
			});
		}
		if (article.section) {
			meta.push({ property: "article:section", content: article.section });
		}
		if (article.author) {
			meta.push({ property: "article:author", content: article.author });
		}
	}

	// JSON-LD 走 head scripts 输出；< 转义为 \u003c，避免内容中出现 </script> 提前闭合
	const scripts = jsonLd.map((ld) => ({
		type: "application/ld+json",
		children: JSON.stringify(ld).replace(/</g, "\\u003c"),
	}));

	return {
		meta,
		links: canonical ? [{ rel: "canonical", href: url }] : undefined,
		scripts: scripts.length > 0 ? scripts : undefined,
	};
}

/* ── 结构化数据（Schema.org JSON-LD） ── */

export function jsonLdPerson(profile: SiteProfileData = PROFILE): JsonLd {
	const locale = getLocale();
	const school = locale === "en" ? profile.schoolEn : profile.school;
	const focus = locale === "en" ? profile.focusEn : profile.focus;
	return {
		"@context": "https://schema.org",
		"@type": "Person",
		"@id": `${SITE_URL}/#person`,
		name: profile.name,
		alternateName: profile.handle,
		url: absoluteUrl("/about"),
		image: imagekitUrl("dam-site/avatar.webp"),
		jobTitle: m.seo_person_job_title(),
		description: m.seo_person_description({ school, focus }),
		...(profile.emails[0] ? { email: `mailto:${profile.emails[0]}` } : {}),
		alumniOf: {
			"@type": "CollegeOrUniversity",
			name: school,
		},
		sameAs: [profile.github, profile.twitter, profile.juejin].filter(Boolean),
		knowsAbout: profile.techStack.filter(Boolean),
	};
}

export function jsonLdWebsite(profile: SiteProfileData = PROFILE): JsonLd {
	const locale = getLocale();
	const focus =
		locale === "en" ? profile.focusEn || profile.focus : profile.focus;
	return {
		"@context": "https://schema.org",
		"@type": "WebSite",
		"@id": `${SITE_URL}/#website`,
		name: SITE_NAME,
		alternateName: `${profile.name} Personal Dev Hub`,
		url: SITE_URL,
		description: m.site_description({
			name: profile.name,
			handle: profile.handle,
			focus,
		}),
		inLanguage: getLocale(),
		author: {
			"@type": "Person",
			"@id": `${SITE_URL}/#person`,
			name: profile.name,
			url: profile.github,
		},
		publisher: {
			"@type": "Person",
			"@id": `${SITE_URL}/#person`,
			name: profile.name,
		},
	};
}

export function jsonLdCollectionPage(
	opts: {
		name: string;
		description: string;
		path: string;
	},
	profile: SiteProfileData = PROFILE,
): JsonLd {
	return {
		"@context": "https://schema.org",
		"@type": "CollectionPage",
		name: opts.name,
		description: opts.description,
		url: absoluteUrl(opts.path),
		inLanguage: getLocale() === "en" ? "en" : "zh-CN",
		isPartOf: {
			"@type": "WebSite",
			"@id": `${SITE_URL}/#website`,
			url: SITE_URL,
		},
		about: {
			"@type": "Person",
			"@id": `${SITE_URL}/#person`,
			name: profile.name,
			url: profile.github,
		},
	};
}

export function jsonLdProfilePage(profile: SiteProfileData = PROFILE): JsonLd {
	return {
		"@context": "https://schema.org",
		"@type": "ProfilePage",
		url: absoluteUrl("/about"),
		name: m.seo_profile_title({ name: profile.name }),
		description: m.seo_profile_description({
			name: profile.name,
			handle: profile.handle,
		}),
		inLanguage: getLocale() === "en" ? "en" : "zh-CN",
		isPartOf: {
			"@type": "WebSite",
			"@id": `${SITE_URL}/#website`,
			url: SITE_URL,
		},
		mainEntity: {
			"@type": "Person",
			"@id": `${SITE_URL}/#person`,
			name: profile.name,
			url: absoluteUrl("/about"),
		},
	};
}

export function jsonLdBreadcrumb(
	items: Array<{ name: string; path: string }>,
): JsonLd {
	return {
		"@context": "https://schema.org",
		"@type": "BreadcrumbList",
		itemListElement: items.map((item, index) => ({
			"@type": "ListItem",
			position: index + 1,
			name: item.name,
			item: absoluteUrl(item.path),
		})),
	};
}

export function jsonLdBlogPosting(
	post: {
		slug: string;
		title: string;
		description: string;
		date: string;
		tags: string[];
		coverImage?: string;
	},
	profile: SiteProfileData = PROFILE,
): JsonLd {
	return {
		"@context": "https://schema.org",
		"@type": "BlogPosting",
		headline: post.title,
		description: post.description,
		datePublished: post.date,
		dateModified: post.date,
		inLanguage: getLocale() === "en" ? "en" : "zh-CN",
		url: absoluteUrl(`/blog/${post.slug}`),
		mainEntityOfPage: {
			"@type": "WebPage",
			"@id": absoluteUrl(`/blog/${post.slug}`),
		},
		image: [absoluteUrl(post.coverImage || DEFAULT_OG_IMAGE)],
		keywords: post.tags.join(", "),
		author: {
			"@type": "Person",
			"@id": `${SITE_URL}/#person`,
			name: profile.name,
			url: absoluteUrl("/about"),
		},
		publisher: {
			"@type": "Person",
			"@id": `${SITE_URL}/#person`,
			name: profile.name,
			url: absoluteUrl("/about"),
		},
	};
}

export function jsonLdItemList(
	name: string,
	items: Array<{ name: string; path: string; description?: string }>,
): JsonLd {
	return {
		"@context": "https://schema.org",
		"@type": "ItemList",
		name,
		numberOfItems: items.length,
		itemListElement: items.map((item, index) => ({
			"@type": "ListItem",
			position: index + 1,
			name: item.name,
			url: absoluteUrl(item.path),
			...(item.description ? { description: item.description } : {}),
		})),
	};
}

export function jsonLdSoftwareSourceCode(
	repo: {
		title: string;
		fullName: string;
		description: string;
		url: string;
		language?: string | null;
		keywords: string[];
		createdAt?: string;
		pushedAt?: string;
		path: string;
	},
	profile: SiteProfileData = PROFILE,
): JsonLd {
	return {
		"@context": "https://schema.org",
		"@type": "SoftwareSourceCode",
		name: repo.title,
		alternateName: repo.fullName,
		description: repo.description,
		codeRepository: repo.url,
		programmingLanguage: repo.language ?? repo.keywords[0] ?? undefined,
		keywords: repo.keywords.join(", "),
		url: absoluteUrl(repo.path),
		...(repo.createdAt ? { dateCreated: repo.createdAt } : {}),
		...(repo.pushedAt ? { dateModified: repo.pushedAt } : {}),
		author: {
			"@type": "Person",
			"@id": `${SITE_URL}/#person`,
			name: profile.name,
			url: profile.github,
		},
	};
}

export function jsonLdFaq(
	questions: Array<{ question: string; answer: string }>,
): JsonLd {
	return {
		"@context": "https://schema.org",
		"@type": "FAQPage",
		mainEntity: questions.map((item) => ({
			"@type": "Question",
			name: item.question,
			acceptedAnswer: {
				"@type": "Answer",
				text: item.answer,
			},
		})),
	};
}

/** 站内公开工具页的 WebApplication 结构化数据（GEO：便于 AI / 搜索引擎理解工具用途） */
export function jsonLdWebApplication(opts: {
	name: string;
	description: string;
	path: string;
	featureList?: string[];
}): JsonLd {
	return {
		"@context": "https://schema.org",
		"@type": "WebApplication",
		name: opts.name,
		description: opts.description,
		url: absoluteUrl(opts.path),
		applicationCategory: "UtilitiesApplication",
		operatingSystem: "Any",
		browserRequirements: "Modern browser with JavaScript enabled",
		inLanguage: getLocale() === "en" ? "en" : "zh-CN",
		isPartOf: {
			"@type": "WebSite",
			"@id": `${SITE_URL}/#website`,
			url: SITE_URL,
		},
		...(opts.featureList?.length
			? { featureList: opts.featureList.join(", ") }
			: {}),
	};
}
