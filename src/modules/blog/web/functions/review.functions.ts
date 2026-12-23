import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const listPendingReviewsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.isOwner) return { allowed: false as const, posts: [] };
		const { listPendingReviews } = await import(
			"#/modules/blog/application/review.service.server"
		);
		return { allowed: true as const, posts: await listPendingReviews() };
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
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.isOwner) throw new Error("仅站点所有者可审核文章");
		const { ensureSiteUser } = await import("#/features/users/users.server");
		const siteUser = await ensureSiteUser(viewer);
		if (!siteUser) throw new Error("无法读取审核人信息");
		const { reviewPost } = await import(
			"#/modules/blog/application/review.service.server"
		);
		return reviewPost({
			slug: ctx.data.slug,
			reviewerUserId: siteUser.id,
			action: ctx.data.action,
			note: ctx.data.note,
		});
	});
