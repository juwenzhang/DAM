/**
 * ImageKit 存储路径约定（dam-* 前缀）。
 * 目录不是环境变量，统一在这里维护，数据库与代码都引用同一套约定。
 */
export const IMAGEKIT_DIRS = {
	posts: "dam-posts",
	blogCovers: "dam-blog-covers",
	blogContent: "dam-blog-content",
	site: "dam-site",
	projects: "dam-projects",
	experienceLogos: "dam-experience-logos",
	photos: "dam-photos",
	decor: "dam-decor",
} as const;

export function postMarkdownFolder(slug: string): string {
	return `/${IMAGEKIT_DIRS.posts}/${slug}`;
}

export function postMarkdownPath(slug: string, version: string): string {
	return `${IMAGEKIT_DIRS.posts}/${slug}/${version}.md`;
}

export function blogCoverFolder(slug: string): string {
	return `/${IMAGEKIT_DIRS.blogCovers}/${slug}`;
}

export function blogCoverPath(slug: string, version: string): string {
	return `${IMAGEKIT_DIRS.blogCovers}/${slug}/${version}.webp`;
}

export function projectCoverKey(owner: string, repo: string): string {
	return `${owner}-${repo}`
		.toLowerCase()
		.replace(/[^a-z0-9._-]+/g, "-")
		.replace(/^-+|-+$/g, "");
}

export function projectCoverFolder(owner: string, repo: string): string {
	return `/${IMAGEKIT_DIRS.projects}/covers/${projectCoverKey(owner, repo)}`;
}

export function projectCoverPath(
	owner: string,
	repo: string,
	version: string,
): string {
	return `${IMAGEKIT_DIRS.projects}/covers/${projectCoverKey(owner, repo)}/${version}.webp`;
}

export function photoWallFolder(id: string): string {
	return `/${IMAGEKIT_DIRS.photos}/${id}`;
}

export function photoWallPath(id: string, version: string): string {
	return `${IMAGEKIT_DIRS.photos}/${id}/${version}.webp`;
}

export function normalizeImageKitPath(path: string): string {
	return path.replace(/^\/+/, "");
}

const DEFAULT_IMAGEKIT_URL_ENDPOINT = "https://ik.imagekit.io/sy7f7ktnd";

function getEndpoint(): string {
	const nodeEndpoint =
		typeof process !== "undefined"
			? process.env.IMAGEKIT_URL_ENDPOINT
			: undefined;
	const viteEndpoint = (
		import.meta.env as { VITE_IMAGEKIT_URL_ENDPOINT?: string } | undefined
	)?.VITE_IMAGEKIT_URL_ENDPOINT;
	return (
		nodeEndpoint ||
		viteEndpoint ||
		DEFAULT_IMAGEKIT_URL_ENDPOINT
	).replace(/\/+$/, "");
}

export function materialIconUrl(name: string): string {
	return imagekitUrl(
		`dam-projects/material-icons/${encodeURIComponent(name)}.svg`,
	);
}

export function materialIconsBaseUrl(): string {
	return `${imagekitUrl("dam-projects/material-icons")}/`;
}

export function socialIconUrl(name: string): string {
	return imagekitUrl(`dam-site/icons/${name}`);
}

/**
 * 把数据库里的 ImageKit 相对路径（或已完整 URL / 本地旧路径）转成可访问 URL。
 * 服务端使用；前端页面拿到的 coverImage 已经是拼好的绝对地址。
 */
export function imagekitUrl(path: string, tr?: string): string {
	if (!path) return "";
	const endpoint = getEndpoint();
	if (/^https?:\/\//i.test(path)) {
		// 兼容历史缓存 / 旧 frontmatter 中其他 ImageKit URL endpoint 的地址：
		// 只要路径属于 dam-* 目录，就重写到当前配置的 endpoint，避免旧账号 endpoint 404。
		if (endpoint) {
			const match = path.match(/^https?:\/\/ik\.imagekit\.io\/[^/]+(\/.*)$/i);
			if (match?.[1]?.includes("/dam-")) {
				const normalized = `${endpoint}/${normalizeImageKitPath(match[1])}`;
				return tr ? `${normalized}?tr=${tr}` : normalized;
			}
		}
		return path;
	}
	// 迁移期兼容仓库内旧路径（如 /blog-covers/xxx.webp）
	if (path.startsWith("/")) return path;
	if (!endpoint) return path;
	const url = `${endpoint}/${normalizeImageKitPath(path)}`;
	return tr ? `${url}?tr=${tr}` : url;
}

export function isImageKitPath(value: string): boolean {
	return (
		!value.startsWith("/") &&
		!value.startsWith("http://") &&
		!value.startsWith("https://")
	);
}
