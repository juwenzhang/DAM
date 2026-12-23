import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const listPendingReviewsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { hasActorPermission } = await import(
			"#/modules/auth/contracts/actor"
		);
		const actor = await getRequestActor();
		if (!hasActorPermission(actor, "posts:review")) {
			return { allowed: false as const, posts: [] };
		}
		const { listPendingReviews } = await import(
			"#/modules/blog/application/review.service.server"
		);
		return { allowed: true as const, posts: await listPendingReviews(actor) };
	},
);

const reviewSchema = z.object({
	slug: z.string().trim().min(1),
	action: z.enum(["approve", "reject"]),
	note: z.string().max(1000).optional(),
});

export const reviewPostFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = reviewSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的审核参数");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		const { reviewPost } = await import(
			"#/modules/blog/application/review.service.server"
		);
		return reviewPost({
			slug: ctx.data.slug,
			action: ctx.data.action,
			note: ctx.data.note,
			actor,
		});
	});
