import {
	type Actor,
	ActorForbiddenError,
	assertSignedInActor,
	hasActorPermission,
} from "@dam/contracts/auth/actor";
import type {
	ReviewPostInput,
	ReviewPostResult,
	SubmitForReviewResult,
} from "@dam/contracts/blog/review";
import { bumpBlogCacheVersion } from "@dam/server-kit/cache/redis.server";
import { getMongoCollection } from "@dam/server-kit/db/mongo.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	NotificationType,
	PostStatus,
	PostVisibility,
} from "@dam/server-kit/generated/prisma/client";
import {
	getEditablePost,
	listAdminPosts,
	publishPost,
} from "#/modules/blog/application/publish.service.server";
import {
	createNotification,
	notifyOwners,
} from "#/modules/notifications/application/notification.service.server";

export async function submitPostForReview(input: {
	slug: string;
	actor: Actor;
	note?: string;
}): Promise<SubmitForReviewResult> {
	assertSignedInActor(input.actor, "请先登录");
	const actorUserId = input.actor.userId;
	if (!actorUserId) throw new ActorForbiddenError("当前用户未关联站点账号");
	const editable = await getEditablePost(input.slug);
	if (!editable) throw new Error(`文章不存在：${input.slug}`);
	const canManageAny =
		input.actor.isOwner || hasActorPermission(input.actor, "posts:read_draft");
	if (!canManageAny && editable.authorUserId !== actorUserId) {
		throw new ActorForbiddenError("只能提交自己的文章");
	}

	const result = await publishPost(
		{ ...editable, status: "pending_review" },
		{ actor: input.actor },
	);

	const prisma = getPrisma();
	const actor = await prisma.user.findUnique({
		where: { id: actorUserId },
		select: { name: true, githubLogin: true },
	});
	const authorName = actor?.name || actor?.githubLogin || "作者";
	const noteLine = input.note?.trim() ? `\n提交说明：${input.note.trim()}` : "";
	const postId = (
		await prisma.post.findUnique({
			where: { slug: input.slug },
			select: { id: true },
		})
	)?.id;
	const notification = await notifyOwners({
		type: NotificationType.POST_SUBMITTED,
		title: `新的文章待审核：${editable.title}`,
		body: `作者：${authorName}（@${actor?.githubLogin || "unknown"}）\n文章：${editable.title}（/${input.slug}）${noteLine}`,
		link: "/settings/manage?status=pending_review",
		actorUserId,
		postId: postId ?? null,
		metadata: { slug: input.slug, version: result.version },
		dedupeKey: `post-submitted:${input.slug}:${result.version}`,
	}).catch((error) => {
		console.warn(
			"[review] 创建提交通知失败：",
			error instanceof Error ? error.message : error,
		);
		return null;
	});

	return {
		slug: input.slug,
		status: "pending_review",
		version: result.version,
		submittedAt: new Date().toISOString(),
		notificationCreated: Boolean(notification),
	};
}

export async function listPendingReviews(actor: Actor) {
	if (!hasActorPermission(actor, "posts:review")) {
		throw new ActorForbiddenError("缺少权限：posts:review");
	}
	const posts = await listAdminPosts(actor);
	return posts.filter((post) => post.status === "pending_review");
}

// 兼容旧导入路径：类型事实源位于 contracts/review.ts
export type {
	ReviewPostInput,
	ReviewPostResult,
	SubmitForReviewResult,
} from "@dam/contracts/blog/review";

export async function reviewPost(
	input: ReviewPostInput & { actor: Actor },
): Promise<ReviewPostResult> {
	assertSignedInActor(input.actor, "请先登录");
	if (!hasActorPermission(input.actor, "posts:review")) {
		throw new ActorForbiddenError("缺少权限：posts:review");
	}
	const reviewerUserId = input.actor.userId;
	if (!reviewerUserId) throw new ActorForbiddenError("审核人未关联站点账号");
	const prisma = getPrisma();
	const record = await prisma.post.findUnique({
		where: { slug: input.slug },
		select: {
			id: true,
			title: true,
			status: true,
			visibility: true,
			authorUserId: true,
			submittedByUserId: true,
			submittedBy: { select: { email: true, name: true } },
		},
	});
	if (!record) throw new Error(`文章不存在：${input.slug}`);
	if (record.status !== PostStatus.PENDING_REVIEW) {
		throw new Error("文章当前不在待审核状态");
	}
	const editable = await getEditablePost(input.slug);
	if (!editable) throw new Error(`文章不存在：${input.slug}`);

	const reviewedAt = new Date();
	const note = input.note?.trim() || null;
	const recipientUserId = record.authorUserId || record.submittedByUserId;

	if (input.action === "approve") {
		const result = await publishPost(
			{
				...editable,
				status: "published",
				authorUserId: record.authorUserId || record.submittedByUserId,
			},
			{ actor: input.actor },
		);
		await prisma.post.update({
			where: { slug: input.slug },
			data: {
				reviewedByUserId: reviewerUserId,
				reviewedAt,
				reviewNote: note,
			},
		});
		if (recipientUserId) {
			await createNotification({
				recipientUserId,
				type: NotificationType.POST_APPROVED,
				title: `文章已通过审核：${record.title}`,
				body: `你的文章《${record.title}》已发布。${note ? `\n审核意见：${note}` : ""}`,
				link:
					result.visibility === "public"
						? `/blog/${input.slug}`
						: "/account/posts",
				actorUserId: reviewerUserId,
				postId: record.id,
				metadata: { slug: input.slug, version: result.version },
				dedupeKey: `post-approved:${input.slug}:${result.version}`,
			}).catch(() => {});
		}
		return {
			slug: input.slug,
			action: "approve",
			status: "published",
			visibility: result.visibility,
			version: result.version,
			url: result.url,
			reviewNote: note ?? undefined,
		};
	}

	// 驳回：退回草稿并保存审核意见
	await prisma.post.update({
		where: { slug: input.slug },
		data: {
			status: PostStatus.DRAFT,
			reviewNote: note || "请修改后重新提交审核",
			reviewedByUserId: reviewerUserId,
			reviewedAt,
		},
	});
	const collection = await getMongoCollection<{
		_id: string;
		status?: string;
		updatedAt?: string;
	}>("post_documents");
	if (collection) {
		await collection
			.updateOne(
				{ _id: input.slug },
				{ $set: { status: "draft", updatedAt: reviewedAt.toISOString() } },
			)
			.catch(() => {});
	}
	await bumpBlogCacheVersion();

	if (recipientUserId) {
		await createNotification({
			recipientUserId,
			type: NotificationType.POST_REJECTED,
			title: `文章需要修改：${record.title}`,
			body: `你的文章《${record.title}》未通过审核。${note ? `\n审核意见：${note}` : ""}`,
			link: "/account/posts",
			actorUserId: reviewerUserId,
			postId: record.id,
			metadata: { slug: input.slug },
			dedupeKey: `post-rejected:${input.slug}:${record.id}:${reviewedAt.getTime()}`,
		}).catch(() => {});
	}
	return {
		slug: input.slug,
		action: "reject",
		status: "draft",
		visibility:
			record.visibility === PostVisibility.PRIVATE ? "private" : "public",
		url: "/account/posts",
		reviewNote: note || "请修改后重新提交审核",
	};
}
