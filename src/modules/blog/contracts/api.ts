import { z } from "zod";
import type { Post, PostMeta } from "#/modules/blog/contracts/post";

/** 对外公开 API 的列表 DTO：不暴露服务端内部 filePath */
export type PublicPostMeta = Omit<PostMeta, "filePath">;

/** 对外公开 API 的详情 DTO：正文遵循登录态预览限制 */
export type PublicPostDetail = Omit<Post, "filePath">;

/** `/api/v1/posts` 写入请求体：创建或覆盖完整文章 */
export const postApiInputSchema = z.object({
	slug: z
		.string()
		.trim()
		.toLowerCase()
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug is invalid"),
	title: z.string().trim().min(1).max(200),
	titleEn: z.string().trim().max(200).optional(),
	description: z.string().trim().min(1).max(2000),
	descriptionEn: z.string().trim().max(2000).optional(),
	date: z
		.string()
		.trim()
		.regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD"),
	tags: z.array(z.string().trim().min(1)).max(30).optional().default([]),
	coverImage: z.string().trim().optional(),
	coverPrompt: z.string().trim().max(1000).optional(),
	status: z.enum(["draft", "pending_review", "published"]).default("draft"),
	visibility: z.enum(["public", "private"]).optional(),
	content: z.string().min(1),
});

/** `/api/v1/posts/$slug` PATCH 请求体：只传需要更新的字段 */
export const postApiPatchSchema = z
	.object({
		title: z.string().trim().min(1).max(200).optional(),
		titleEn: z.string().trim().max(200).optional(),
		description: z.string().trim().min(1).max(2000).optional(),
		descriptionEn: z.string().trim().max(2000).optional(),
		date: z
			.string()
			.trim()
			.regex(/^\d{4}-\d{2}-\d{2}$/, "date must be YYYY-MM-DD")
			.optional(),
		tags: z.array(z.string().trim().min(1)).max(30).optional(),
		coverImage: z.string().trim().optional(),
		coverPrompt: z.string().trim().max(1000).optional(),
		status: z.enum(["draft", "pending_review", "published"]).optional(),
		visibility: z.enum(["public", "private"]).optional(),
		content: z.string().min(1).optional(),
	})
	.refine(
		(data) => Object.values(data).some((value) => value !== undefined),
		"at least one field is required",
	);

/** `/api/v1/reviews` 请求体 */
export const reviewApiInputSchema = z.object({
	slug: z
		.string()
		.trim()
		.toLowerCase()
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "slug is invalid"),
	action: z.enum(["submit", "approve", "reject"]),
	note: z.string().trim().max(1000).optional(),
});
