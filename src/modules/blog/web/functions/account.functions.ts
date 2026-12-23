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

export const listMyPostsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { hasActorPermission, isSignedInActor } = await import(
			"#/modules/auth/contracts/actor"
		);
		const actor = await getRequestActor();
		if (!isSignedInActor(actor) || !actor.userId) {
			return { allowed: false as const, posts: [], canWrite: false };
		}
		const { listPostsForUser } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		return {
			allowed: true as const,
			posts: await listPostsForUser(actor),
			canWrite: hasActorPermission(actor, "posts:write"),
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
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		const { setPostVisibilityForActor } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		return setPostVisibilityForActor(ctx.data, actor);
	});

export const submitMyPostForReviewFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = slugSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的文章 slug");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		const { submitPostForReview } = await import(
			"#/modules/blog/application/review.service.server"
		);
		return submitPostForReview({ slug: ctx.data.slug, actor });
	});

export const deleteMyPostFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = slugSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的文章 slug");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		const { deletePost } = await import(
			"#/modules/blog/application/publish.service.server"
		);
		const result = await deletePost(ctx.data.slug, actor);
		if (!result) throw new Error("文章不存在或已被删除");
		return result;
	});
