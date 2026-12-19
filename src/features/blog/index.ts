export interface PostMeta {
	slug: string;
	title: string;
	description: string;
	date: string;
	tags: string[];
	coverImage: string;
	filePath: string;
}

export interface Post extends PostMeta {
	html: string;
}
