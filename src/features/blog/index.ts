export interface PostMeta {
	slug: string;
	title: string;
	titleEn?: string;
	description: string;
	descriptionEn?: string;
	date: string;
	tags: string[];
	coverImage: string;
	filePath: string;
}

export interface TocItem {
	id: string;
	text: string;
	level: 2 | 3;
}

export interface Post extends PostMeta {
	html: string;
	toc: TocItem[];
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
