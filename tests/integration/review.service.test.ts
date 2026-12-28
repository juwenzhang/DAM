import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("#/modules/blog/application/publish.service.server", () => ({
	getEditablePost: rstest.fn(),
	listAdminPosts: rstest.fn(),
	publishPost: rstest.fn(),
}));

rstest.mock(
	"#/modules/notifications/application/notification.service.server",
	() => ({
		createNotification: rstest.fn(),
		notifyOwners: rstest.fn(),
	}),
);

rstest.mock("@dam/server-kit/cache/redis.server", () => ({
	bumpBlogCacheVersion: rstest.fn(),
}));

rstest.mock("@dam/server-kit/db/mongo.server", () => ({
	getMongoCollection: rstest.fn(),
}));

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { type Actor, ActorForbiddenError } from "@dam/contracts/auth/actor";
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
	listPendingReviews,
	reviewPost,
	submitPostForReview,
} from "#/modules/blog/application/review.service.server";
import {
	createNotification,
	notifyOwners,
} from "#/modules/notifications/application/notification.service.server";
import { ownerActor, standardViewer } from "../helpers/api-v1-route";

const getEditablePostMock = rstest.mocked(getEditablePost);
const listAdminPostsMock = rstest.mocked(listAdminPosts);
const publishPostMock = rstest.mocked(publishPost);
const createNotificationMock = rstest.mocked(createNotification);
const notifyOwnersMock = rstest.mocked(notifyOwners);
const bumpBlogCacheVersionMock = rstest.mocked(bumpBlogCacheVersion);
const getMongoCollectionMock = rstest.mocked(getMongoCollection);
const getPrismaMock = rstest.mocked(getPrisma);

interface PrismaMock {
	user: { findUnique: ReturnType<typeof rstest.fn> };
	post: {
		findUnique: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
	};
}

function createPrismaMock(): PrismaMock {
	return {
		user: { findUnique: rstest.fn() },
		post: { findUnique: rstest.fn(), update: rstest.fn() },
	};
}

function editablePost(overrides: Record<string, unknown> = {}) {
	return {
		slug: "pending-post",
		title: "Pending Post",
		description: "desc",
		date: "2026-01-01",
		tags: [],
		status: "draft",
		visibility: "public",
		content: "content",
		authorUserId: "author-1",
		...overrides,
	};
}

const authorActor: Actor = {
	kind: "viewer",
	userId: "author-1",
	login: "author",
	name: "Author",
	isOwner: false,
	isPrimaryOwner: false,
	permissions: ["posts:write"],
};

describe("submitPostForReview", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		getEditablePostMock.mockResolvedValue(editablePost() as never);
		publishPostMock.mockResolvedValue({
			slug: "pending-post",
			status: "pending_review",
			visibility: "public",
			version: "pending-1",
			url: "/blog/pending-post",
		} as never);
		prisma.user.findUnique.mockResolvedValue({
			name: "Author",
			githubLogin: "author",
		});
		prisma.post.findUnique.mockResolvedValue({ id: "post-1" });
		notifyOwnersMock.mockResolvedValue({ id: "notification-1" } as never);
	});

	test("requires a signed-in actor with a linked user id", async () => {
		await expect(
			submitPostForReview({
				slug: "pending-post",
				actor: {
					kind: "anonymous",
					isOwner: false,
					isPrimaryOwner: false,
					permissions: [],
				},
			}),
		).rejects.toBeInstanceOf(ActorForbiddenError);

		await expect(
			submitPostForReview({
				slug: "pending-post",
				actor: {
					kind: "viewer",
					identityId: "gh-1",
					login: "ghost",
					isOwner: false,
					isPrimaryOwner: false,
					permissions: ["posts:write"],
				},
			}),
		).rejects.toThrow("当前用户未关联站点账号");
		expect(publishPostMock).not.toHaveBeenCalled();
	});

	test("throws when the post does not exist", async () => {
		getEditablePostMock.mockResolvedValue(null);
		await expect(
			submitPostForReview({ slug: "missing", actor: authorActor }),
		).rejects.toThrow("文章不存在：missing");
	});

	test("rejects submitting someone else's post without review permissions", async () => {
		getEditablePostMock.mockResolvedValue(
			editablePost({ authorUserId: "someone-else" }) as never,
		);
		await expect(
			submitPostForReview({ slug: "pending-post", actor: authorActor }),
		).rejects.toThrow("只能提交自己的文章");
		expect(publishPostMock).not.toHaveBeenCalled();
	});

	test("submits own post, publishes pending state and notifies owners", async () => {
		const result = await submitPostForReview({
			slug: "pending-post",
			actor: authorActor,
			note: "  请审核  ",
		});

		expect(publishPostMock).toHaveBeenCalledWith(
			{ ...editablePost(), status: "pending_review" },
			{ actor: authorActor },
		);
		expect(result).toMatchObject({
			slug: "pending-post",
			status: "pending_review",
			version: "pending-1",
			notificationCreated: true,
		});
		expect(Number.isNaN(Date.parse(result.submittedAt))).toBe(false);
		expect(notifyOwnersMock).toHaveBeenCalledWith(
			expect.objectContaining({
				type: NotificationType.POST_SUBMITTED,
				title: "新的文章待审核：Pending Post",
				link: "/settings/manage?status=pending_review",
				actorUserId: "author-1",
				postId: "post-1",
				dedupeKey: "post-submitted:pending-post:pending-1",
				metadata: { slug: "pending-post", version: "pending-1" },
			}),
		);
		const payload = notifyOwnersMock.mock.calls[0][0];
		expect(payload.body).toContain("提交说明：请审核");
	});

	test("owners may submit any post and notification failures degrade gracefully", async () => {
		getEditablePostMock.mockResolvedValue(
			editablePost({ authorUserId: "someone-else" }) as never,
		);
		notifyOwnersMock.mockRejectedValue(new Error("notification down"));
		rstest.spyOn(console, "warn").mockImplementation(() => {});

		const result = await submitPostForReview({
			slug: "pending-post",
			actor: ownerActor,
		});
		expect(result.notificationCreated).toBe(false);
		expect(console.warn).toHaveBeenCalled();
	});
});

describe("listPendingReviews", () => {
	beforeEach(() => {
		listAdminPostsMock.mockResolvedValue([
			{ slug: "pending", status: "pending_review" },
			{ slug: "published", status: "published" },
			{ slug: "draft", status: "draft" },
		] as never);
	});

	test("requires posts:review permission", async () => {
		await expect(listPendingReviews(standardViewer)).rejects.toBeInstanceOf(
			ActorForbiddenError,
		);
		expect(listAdminPostsMock).not.toHaveBeenCalled();
	});

	test("returns only pending_review posts", async () => {
		await expect(listPendingReviews(ownerActor)).resolves.toEqual([
			{ slug: "pending", status: "pending_review" },
		]);
		expect(listAdminPostsMock).toHaveBeenCalledWith(ownerActor);
	});
});

describe("reviewPost", () => {
	let prisma: PrismaMock;
	let mongoCollection: {
		updateOne: ReturnType<typeof rstest.fn>;
	};

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		mongoCollection = { updateOne: rstest.fn() };
		mongoCollection.updateOne.mockResolvedValue({ modifiedCount: 1 });
		getMongoCollectionMock.mockResolvedValue(mongoCollection as never);
		bumpBlogCacheVersionMock.mockResolvedValue(null);
		getEditablePostMock.mockResolvedValue(editablePost() as never);
		createNotificationMock.mockResolvedValue({ id: "notification-1" } as never);
		prisma.post.update.mockResolvedValue({});
		prisma.post.findUnique.mockResolvedValue({
			id: "post-1",
			title: "Pending Post",
			status: PostStatus.PENDING_REVIEW,
			visibility: PostVisibility.PUBLIC,
			authorUserId: "author-1",
			submittedByUserId: null,
			submittedBy: null,
		});
		publishPostMock.mockResolvedValue({
			slug: "pending-post",
			status: "published",
			visibility: "public",
			version: "v2",
			url: "/blog/pending-post",
		} as never);
	});

	test("validates actor permissions and linked user id", async () => {
		await expect(
			reviewPost({
				slug: "pending-post",
				action: "approve",
				actor: {
					kind: "anonymous",
					isOwner: false,
					isPrimaryOwner: false,
					permissions: [],
				},
			}),
		).rejects.toBeInstanceOf(ActorForbiddenError);

		await expect(
			reviewPost({
				slug: "pending-post",
				action: "approve",
				actor: standardViewer,
			}),
		).rejects.toThrow("缺少权限：posts:review");

		await expect(
			reviewPost({
				slug: "pending-post",
				action: "approve",
				actor: {
					kind: "viewer",
					identityId: "gh-owner",
					login: "owner",
					isOwner: true,
					isPrimaryOwner: true,
					permissions: [],
				},
			}),
		).rejects.toThrow("审核人未关联站点账号");
		expect(prisma.post.findUnique).not.toHaveBeenCalled();
	});

	test("validates post existence and pending_review status", async () => {
		prisma.post.findUnique.mockResolvedValueOnce(null);
		await expect(
			reviewPost({ slug: "missing", action: "approve", actor: ownerActor }),
		).rejects.toThrow("文章不存在：missing");

		prisma.post.findUnique.mockResolvedValueOnce({
			id: "post-1",
			title: "Draft",
			status: PostStatus.DRAFT,
			visibility: PostVisibility.PUBLIC,
			authorUserId: "author-1",
			submittedByUserId: null,
			submittedBy: null,
		});
		await expect(
			reviewPost({
				slug: "pending-post",
				action: "approve",
				actor: ownerActor,
			}),
		).rejects.toThrow("文章当前不在待审核状态");

		prisma.post.findUnique.mockResolvedValueOnce({
			id: "post-1",
			title: "Pending",
			status: PostStatus.PENDING_REVIEW,
			visibility: PostVisibility.PUBLIC,
			authorUserId: "author-1",
			submittedByUserId: null,
			submittedBy: null,
		});
		getEditablePostMock.mockResolvedValueOnce(null);
		await expect(
			reviewPost({
				slug: "pending-post",
				action: "approve",
				actor: ownerActor,
			}),
		).rejects.toThrow("文章不存在：pending-post");
	});

	test("approve publishes public posts and notifies the author", async () => {
		const result = await reviewPost({
			slug: "pending-post",
			action: "approve",
			note: "  LGTM  ",
			actor: ownerActor,
		});

		expect(publishPostMock).toHaveBeenCalledWith(
			expect.objectContaining({
				slug: "pending-post",
				status: "published",
				authorUserId: "author-1",
			}),
			{ actor: ownerActor },
		);
		expect(prisma.post.update).toHaveBeenCalledWith({
			where: { slug: "pending-post" },
			data: {
				reviewedByUserId: "owner-1",
				reviewedAt: expect.any(Date),
				reviewNote: "LGTM",
			},
		});
		expect(createNotificationMock).toHaveBeenCalledWith(
			expect.objectContaining({
				recipientUserId: "author-1",
				type: NotificationType.POST_APPROVED,
				title: "文章已通过审核：Pending Post",
				link: "/blog/pending-post",
				actorUserId: "owner-1",
				postId: "post-1",
				dedupeKey: "post-approved:pending-post:v2",
			}),
		);
		expect(result).toEqual({
			slug: "pending-post",
			action: "approve",
			status: "published",
			visibility: "public",
			version: "v2",
			url: "/blog/pending-post",
			reviewNote: "LGTM",
		});
	});

	test("approve falls back to submitter, private link and swallows notification errors", async () => {
		prisma.post.findUnique.mockResolvedValue({
			id: "post-1",
			title: "Pending Post",
			status: PostStatus.PENDING_REVIEW,
			visibility: PostVisibility.PUBLIC,
			authorUserId: null,
			submittedByUserId: "submitter-1",
			submittedBy: null,
		});
		publishPostMock.mockResolvedValue({
			slug: "pending-post",
			status: "published",
			visibility: "private",
			version: "v3",
			url: "/blog/pending-post",
		} as never);
		createNotificationMock.mockRejectedValue(new Error("notify failed"));

		const result = await reviewPost({
			slug: "pending-post",
			action: "approve",
			actor: ownerActor,
		});

		expect(publishPostMock).toHaveBeenCalledWith(
			expect.objectContaining({ authorUserId: "submitter-1" }),
			{ actor: ownerActor },
		);
		expect(createNotificationMock).toHaveBeenCalledWith(
			expect.objectContaining({
				recipientUserId: "submitter-1",
				link: "/account/posts",
			}),
		);
		expect(result).toMatchObject({
			status: "published",
			visibility: "private",
			url: "/blog/pending-post",
		});
		expect(result.reviewNote).toBeUndefined();
	});

	test("reject returns post to draft, updates Mongo and cache, notifies author", async () => {
		prisma.post.findUnique.mockResolvedValue({
			id: "post-1",
			title: "Pending Post",
			status: PostStatus.PENDING_REVIEW,
			visibility: PostVisibility.PRIVATE,
			authorUserId: "author-1",
			submittedByUserId: null,
			submittedBy: null,
		});

		const result = await reviewPost({
			slug: "pending-post",
			action: "reject",
			actor: ownerActor,
		});

		expect(prisma.post.update).toHaveBeenCalledWith({
			where: { slug: "pending-post" },
			data: {
				status: PostStatus.DRAFT,
				reviewNote: "请修改后重新提交审核",
				reviewedByUserId: "owner-1",
				reviewedAt: expect.any(Date),
			},
		});
		expect(mongoCollection.updateOne).toHaveBeenCalledWith(
			{ _id: "pending-post" },
			{ $set: { status: "draft", updatedAt: expect.any(String) } },
		);
		expect(bumpBlogCacheVersionMock).toHaveBeenCalledTimes(1);
		expect(createNotificationMock).toHaveBeenCalledWith(
			expect.objectContaining({
				recipientUserId: "author-1",
				type: NotificationType.POST_REJECTED,
				link: "/account/posts",
				postId: "post-1",
				metadata: { slug: "pending-post" },
			}),
		);
		expect(result).toEqual({
			slug: "pending-post",
			action: "reject",
			status: "draft",
			visibility: "private",
			url: "/account/posts",
			reviewNote: "请修改后重新提交审核",
		});
	});

	test("reject keeps custom note and tolerates Mongo/notification failures", async () => {
		prisma.post.findUnique.mockResolvedValue({
			id: "post-1",
			title: "Pending Post",
			status: PostStatus.PENDING_REVIEW,
			visibility: PostVisibility.PUBLIC,
			authorUserId: "author-1",
			submittedByUserId: null,
			submittedBy: null,
		});
		mongoCollection.updateOne.mockRejectedValue(new Error("mongo down"));
		createNotificationMock.mockRejectedValue(new Error("notify down"));
		rstest.spyOn(console, "warn").mockImplementation(() => {});

		const result = await reviewPost({
			slug: "pending-post",
			action: "reject",
			note: "补充代码示例",
			actor: ownerActor,
		});

		expect(result).toEqual({
			slug: "pending-post",
			action: "reject",
			status: "draft",
			visibility: "public",
			url: "/account/posts",
			reviewNote: "补充代码示例",
		});
		expect(bumpBlogCacheVersionMock).toHaveBeenCalled();
	});
});
