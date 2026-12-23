import type { Post, PostMeta } from "#/modules/blog/contracts/post";

/** 对外公开 API 的列表 DTO：不暴露服务端内部 filePath */
export type PublicPostMeta = Omit<PostMeta, "filePath">;

/** 对外公开 API 的详情 DTO：正文遵循登录态预览限制 */
export type PublicPostDetail = Omit<Post, "filePath">;
