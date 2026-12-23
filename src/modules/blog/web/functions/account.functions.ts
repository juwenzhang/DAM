import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const slugSchema = z.object({
	slug: z
		.string()
		.trim()
		.toLowerCase()
		.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),
});

const visibilitySchema = slugSchema.extend({
	visibility: z.enum(["public", "private"]),
});

async function requireSignedInSiteUser() {
	const { getViewer } = await import("#/features/auth/auth.server");
	const viewer = await getViewer();
	if (!viewer.signedIn) throw new Error("请先登录");
	const { ensureSiteUser } = await import("#/features/users/users.server");
	const siteUser = await ensureSiteUser(viewer);
	if (!siteUser) throw new Error("无法读取用户信息");
	return { viewer, siteUser };
}

export const listMyPostsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) {
			return { allowed: false as const, posts: [], canWrite: false };
		}
		const { ensureSiteUser } = await import("#/features/users/users.server");
		const siteUser = await ensureSiteUser(viewer);
		if (!siteUser) {
			return { allowed: false as const, posts: [], canWrite: false };
		}
		const { listPostsForUser } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		const { getViewerMcpCapabilities } = await import(
			"#/modules/mcp/infrastructure/tokens.server"
		);
		const capabilities = await getViewerMcpCapabilities(viewer);
		const canWrite =
			viewer.isOwner || capabilities.permissions.includes("posts:write");
		return {
			allowed: true as const,
			posts: await listPostsForUser(siteUser.id),
			canWrite,
		};
	},
);

export const setMyPostVisibilityFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = visibilitySchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的文章可见性参数");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { viewer, siteUser } = await requireSignedInSiteUser();
		const { getPrisma } = await import("#/server/db/prisma.server");
		const post = await getPrisma().post.findUnique({
			where: { slug: ctx.data.slug },
			select: { authorUserId: true },
		});
		if (!post) throw new Error("文章不存在");
		const isAuthor = post.authorUserId === siteUser.id;
		if (!viewer.isOwner && !isAuthor) {
			throw new Error("只能管理自己的文章");
		}
		if (!viewer.isOwner && ctx.data.visibility === "public") {
			throw new Error("公开文章需要站长审核发布，请先提交审核");
		}
		const { getEditablePost, publishPost } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		const editable = await getEditablePost(ctx.data.slug);
		if (!editable) throw new Error("文章不存在");
		return publishPost(
			{
				...editable,
				status: "published",
				visibility: ctx.data.visibility,
			},
			{ actorUserId: siteUser.id },
		);
	});

export const submitMyPostForReviewFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = slugSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的文章 slug");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { viewer, siteUser } = await requireSignedInSiteUser();
		const { getPrisma } = await import("#/server/db/prisma.server");
		const post = await getPrisma().post.findUnique({
			where: { slug: ctx.data.slug },
			select: { authorUserId: true },
		});
		if (!post) throw new Error("文章不存在");
		if (!viewer.isOwner && post.authorUserId !== siteUser.id) {
			throw new Error("只能提交自己的文章");
		}
		const { submitPostForReview } = await import(
			"#/modules/blog/application/review.service.server"
		);
		return submitPostForReview({
			slug: ctx.data.slug,
			actorUserId: siteUser.id,
		});
	});

export const deleteMyPostFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = slugSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的文章 slug");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { viewer, siteUser } = await requireSignedInSiteUser();
		const { getPrisma } = await import("#/server/db/prisma.server");
		const post = await getPrisma().post.findUnique({
			where: { slug: ctx.data.slug },
			select: { authorUserId: true, status: true, visibility: true },
		});
		if (!post) throw new Error("文章不存在");
		if (!viewer.isOwner && post.authorUserId !== siteUser.id) {
			throw new Error("只能删除自己的文章");
		}
		if (
			!viewer.isOwner &&
			post.status === "PUBLISHED" &&
			post.visibility === "PUBLIC"
		) {
			throw new Error("已公开文章请联系站长删除");
		}
		const { deletePost } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		const result = await deletePost(ctx.data.slug);
		if (!result) throw new Error("文章不存在或已被删除");
		return result;
	});
