import { imagekitUrl } from "#/modules/media/domain/imagekit-paths";

/** 缓存结构版本：缓存字段 / URL 语义变化时 +1，自动隔离旧缓存 */
export const BLOG_CACHE_SCHEMA = 4;

export interface PostCollaboratorView {
	login: string;
	name: string;
	avatarUrl: string | null;
	role: "author" | "collaborator";
}

export interface PostMeta {
	slug: string;
	title: string;
	titleEn?: string;
	description: string;
	descriptionEn?: string;
	date: string;
	tags: string[];
	coverImage: string;
	viewCount: number;
	/** 公开列表 / 详情可展示的作者与协作者（旧文章为空时由前端回退站长） */
	collaborators?: PostCollaboratorView[];
	visibility?: "public" | "private";
	/** 仅服务端内部使用，不随列表 / 访客响应下发给浏览器 */
	filePath?: string;
	updatedAt?: string;
}

export interface TocItem {
	id: string;
	text: string;
	level: 1 | 2 | 3;
}

export interface Post extends PostMeta {
	html: string;
	toc: TocItem[];
	/** 未登录访问时仅返回前一半正文预览，完整正文不随响应下发 */
	restricted?: boolean;
}

export function localizedPostTitle(post: PostMeta, locale: string): string {
	return locale === "en" && post.titleEn ? post.titleEn : post.title;
}

export function localizedPostDescription(
	post: PostMeta,
	locale: string,
): string {
	return locale === "en" && post.descriptionEn
		? post.descriptionEn
		: post.description;
}

export const FALLBACK_COLLABORATOR: PostCollaboratorView = {
	login: "juwenzhang",
	name: "luhanxin",
	avatarUrl: imagekitUrl("dam-site/avatar.webp"),
	role: "author",
};

export function resolvePostCollaborators(
	post: Pick<PostMeta, "collaborators">,
	fallback: PostCollaboratorView = FALLBACK_COLLABORATOR,
): PostCollaboratorView[] {
	return post.collaborators && post.collaborators.length > 0
		? post.collaborators
		: [fallback];
}
