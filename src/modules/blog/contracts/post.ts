export type { Post, PostMeta, TocItem } from "#/modules/blog/domain/post";

export type PostEditorStatus = "draft" | "pending_review" | "published";
export type PostEditorVisibility = "public" | "private";

export type PostEditorInput = {
	slug: string;
	title: string;
	titleEn?: string;
	description: string;
	descriptionEn?: string;
	date: string;
	tags: string[];
	coverImage?: string;
	coverPrompt?: string;
	status: PostEditorStatus;
	content: string;
	visibility?: PostEditorVisibility;
	// 只读附属信息（getEditablePost 返回，供权限判断与 UI 展示）
	authorUserId?: string | null;
	submittedByUserId?: string | null;
	submittedAt?: string | null;
	reviewNote?: string | null;
};

export interface PublishResult {
	slug: string;
	status: PostEditorStatus;
	visibility: PostEditorVisibility;
	version: string;
	markdownPath: string | null;
	coverImagePath: string | null;
	coverImageUrl: string;
	coverSource?: "imglink" | "fallback" | "provided";
	url: string;
}

export interface DeletePostResult {
	slug: string;
	deletedFiles: number;
	warnings: string[];
}

export interface MarkdownParseResult {
	slug: string;
	title: string;
	titleEn?: string;
	description: string;
	descriptionEn?: string;
	date: string;
	tags: string[];
	coverImage?: string;
	coverPrompt?: string;
	visibility?: PostEditorVisibility;
	content: string;
}
