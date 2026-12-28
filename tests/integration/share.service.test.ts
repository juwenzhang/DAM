import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

rstest.mock("#/modules/blog/infrastructure/post.repository.server", () => ({
	findPublishedPost: rstest.fn(),
}));

import { createHash } from "node:crypto";
import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	PostStatus,
	PostVisibility,
} from "@dam/server-kit/generated/prisma/client";
import {
	createPostShareLink,
	deleteShareTokenById,
	listShareTokensForAdmin,
	renewShareTokenById,
	resolveSharedPost,
	revokeShareTokenById,
	SHARE_TOKEN_MAX_USES,
	SHARE_TOKEN_TTL_MS,
	shareSeenCookieName,
} from "#/modules/blog/application/share.service.server";
import { findPublishedPost } from "#/modules/blog/infrastructure/post.repository.server";
import {
	emptyActor,
	ownerActor,
	standardViewer,
} from "../helpers/api-v1-route";

const getPrismaMock = rstest.mocked(getPrisma);
const findPublishedPostMock = rstest.mocked(findPublishedPost);

interface PrismaMock {
	post: { findFirst: ReturnType<typeof rstest.fn> };
	postShareToken: {
		create: ReturnType<typeof rstest.fn>;
		findMany: ReturnType<typeof rstest.fn>;
		findUnique: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
		updateMany: ReturnType<typeof rstest.fn>;
		deleteMany: ReturnType<typeof rstest.fn>;
	};
}

function createPrismaMock(): PrismaMock {
	return {
		post: { findFirst: rstest.fn() },
		postShareToken: {
			create: rstest.fn(),
			findMany: rstest.fn(),
			findUnique: rstest.fn(),
			update: rstest.fn(),
			updateMany: rstest.fn(),
			deleteMany: rstest.fn(),
		},
	};
}

function hashToken(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

const RAW_TOKEN = "a".repeat(32);
const publishedPost = {
	slug: "hello-world",
	title: "Hello World",
	content: "full html",
	filePath: "/posts/hello-world.md",
} as never;

function shareRecord(overrides: Record<string, unknown> = {}) {
	return {
		id: "share-1",
		tokenHash: hashToken(RAW_TOKEN),
		revokedAt: null as Date | null,
		expiresAt: new Date(Date.now() + SHARE_TOKEN_TTL_MS),
		maxUses: 5,
		usedCount: 1,
		sharerName: "luhanxin",
		createdBy: "owner-1",
		lastUsedAt: null as Date | null,
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		post: {
			slug: "hello-world",
			status: PostStatus.PUBLISHED,
			visibility: PostVisibility.PUBLIC,
		},
		...overrides,
	};
}

function adminRow(overrides: Record<string, unknown> = {}) {
	return {
		...shareRecord(),
		post: {
			slug: "hello-world",
			title: "Hello World",
			status: PostStatus.PUBLISHED,
			visibility: PostVisibility.PUBLIC,
		},
		...overrides,
	};
}

describe("createPostShareLink", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		prisma.post.findFirst.mockResolvedValue({ id: "post-1" });
		prisma.postShareToken.deleteMany.mockResolvedValue({ count: 0 });
		prisma.postShareToken.create.mockResolvedValue({ id: "share-1" });
	});

	test("requires a signed-in actor", async () => {
		await expect(
			createPostShareLink("hello-world", emptyActor()),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(prisma.post.findFirst).not.toHaveBeenCalled();
	});

	test("rejects posts that are not published and public", async () => {
		prisma.post.findFirst.mockResolvedValue(null);
		await expect(
			createPostShareLink("hello-world", ownerActor),
		).rejects.toThrow("文章不存在或尚未发布");
	});

	test("creates a share token with defaults, cleanup and hashed storage", async () => {
		const result = await createPostShareLink("hello-world", ownerActor, {
			maxUses: 500,
			expiresInDays: 0,
		});

		expect(result.token).toMatch(/^[A-Za-z0-9_-]{20,200}$/);
		expect(result.path).toBe(`/share/${result.token}`);
		expect(result.maxUses).toBe(SHARE_TOKEN_MAX_USES);
		expect(result.remainingUses).toBe(SHARE_TOKEN_MAX_USES);
		expect(result.sharerName).toBe("luhanxin");
		expect(Number.isNaN(Date.parse(result.expiresAt))).toBe(false);
		expect(prisma.post.findFirst).toHaveBeenCalledWith({
			where: {
				slug: "hello-world",
				status: PostStatus.PUBLISHED,
				visibility: PostVisibility.PUBLIC,
			},
			select: { id: true },
		});
		expect(prisma.postShareToken.deleteMany).toHaveBeenCalledWith({
			where: {
				postId: "post-1",
				OR: [
					{ expiresAt: { lt: expect.any(Date) } },
					{ revokedAt: { not: null } },
				],
			},
		});
		expect(prisma.postShareToken.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				tokenHash: hashToken(result.token),
				postId: "post-1",
				createdBy: "owner-1",
				sharerName: "luhanxin",
				maxUses: SHARE_TOKEN_MAX_USES,
			}),
		});
	});

	test("honors explicit options within bounds and ignores cleanup failures", async () => {
		prisma.postShareToken.deleteMany.mockRejectedValue(
			new Error("cleanup failed"),
		);
		const result = await createPostShareLink("hello-world", standardViewer, {
			maxUses: 3,
			expiresInDays: 14,
		});
		expect(result.maxUses).toBe(3);
		expect(result.remainingUses).toBe(3);
		expect(result.sharerName).toBe("Alice");
		const data = prisma.postShareToken.create.mock.calls[0][0].data as {
			createdBy: string;
			expiresAt: Date;
		};
		expect(data.createdBy).toBe("user-1");
		const deltaDays = (data.expiresAt.getTime() - Date.now()) / 86_400_000;
		expect(deltaDays).toBeGreaterThan(13.9);
		expect(deltaDays).toBeLessThanOrEqual(14);
	});
});

describe("resolveSharedPost", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		findPublishedPostMock.mockResolvedValue(publishedPost);
		prisma.postShareToken.updateMany.mockResolvedValue({ count: 1 });
	});

	test("rejects tokens with invalid format without touching the database", async () => {
		await expect(resolveSharedPost("bad", emptyActor())).resolves.toEqual({
			status: "invalid",
		});
		expect(prisma.postShareToken.findUnique).not.toHaveBeenCalled();
	});

	test("returns invalid for missing, revoked, non-public or unreadable posts", async () => {
		prisma.postShareToken.findUnique.mockResolvedValueOnce(null);
		await expect(resolveSharedPost(RAW_TOKEN, emptyActor())).resolves.toEqual({
			status: "invalid",
		});

		prisma.postShareToken.findUnique.mockResolvedValueOnce(
			shareRecord({ revokedAt: new Date() }),
		);
		await expect(resolveSharedPost(RAW_TOKEN, emptyActor())).resolves.toEqual({
			status: "invalid",
		});

		for (const post of [
			{
				slug: "hello-world",
				status: PostStatus.DRAFT,
				visibility: PostVisibility.PUBLIC,
			},
			{
				slug: "hello-world",
				status: PostStatus.PUBLISHED,
				visibility: PostVisibility.PRIVATE,
			},
		]) {
			prisma.postShareToken.findUnique.mockResolvedValueOnce(
				shareRecord({ post }),
			);
			await expect(resolveSharedPost(RAW_TOKEN, emptyActor())).resolves.toEqual(
				{
					status: "invalid",
				},
			);
		}

		prisma.postShareToken.findUnique.mockResolvedValueOnce(shareRecord());
		findPublishedPostMock.mockResolvedValueOnce(null);
		await expect(resolveSharedPost(RAW_TOKEN, emptyActor())).resolves.toEqual({
			status: "invalid",
		});
	});

	test("returns expired for expired tokens", async () => {
		prisma.postShareToken.findUnique.mockResolvedValue(
			shareRecord({ expiresAt: new Date(Date.now() - 1000) }),
		);
		await expect(resolveSharedPost(RAW_TOKEN, emptyActor())).resolves.toEqual({
			status: "expired",
		});
		expect(findPublishedPostMock).not.toHaveBeenCalled();
	});

	test("consumes one share use for anonymous visitors and returns remaining uses", async () => {
		prisma.postShareToken.findUnique
			.mockResolvedValueOnce(shareRecord({ usedCount: 1, maxUses: 5 }))
			.mockResolvedValueOnce({ usedCount: 2 });

		const result = await resolveSharedPost(RAW_TOKEN, emptyActor());

		expect(result).toEqual({
			status: "ok",
			post: publishedPost,
			share: {
				sharerName: "luhanxin",
				remainingUses: 3,
				maxUses: 5,
				expiresAt: expect.any(String),
			},
		});
		expect(prisma.postShareToken.updateMany).toHaveBeenCalledWith({
			where: {
				id: "share-1",
				revokedAt: null,
				expiresAt: { gt: expect.any(Date) },
				usedCount: { lt: 5 },
			},
			data: {
				usedCount: { increment: 1 },
				lastUsedAt: expect.any(Date),
			},
		});
	});

	test("consume=false checks limits without consuming a use", async () => {
		prisma.postShareToken.findUnique
			.mockResolvedValueOnce(shareRecord({ usedCount: 1, maxUses: 5 }))
			.mockResolvedValueOnce({
				usedCount: 1,
				maxUses: 5,
				expiresAt: new Date(Date.now() + 60_000),
				revokedAt: null,
			});
		const result = await resolveSharedPost(RAW_TOKEN, emptyActor(), {
			consume: false,
		});
		expect(result).toMatchObject({
			status: "ok",
			share: { remainingUses: 4, maxUses: 5 },
		});
		expect(prisma.postShareToken.updateMany).not.toHaveBeenCalled();

		prisma.postShareToken.findUnique
			.mockResolvedValueOnce(shareRecord({ usedCount: 5, maxUses: 5 }))
			.mockResolvedValueOnce({
				usedCount: 5,
				maxUses: 5,
				expiresAt: new Date(Date.now() + 60_000),
				revokedAt: null,
			});
		await expect(
			resolveSharedPost(RAW_TOKEN, emptyActor(), { consume: false }),
		).resolves.toEqual({ status: "exhausted" });
	});

	test("maps failed anonymous increment to revoked/expired/exhausted", async () => {
		prisma.postShareToken.updateMany.mockResolvedValue({ count: 0 });

		prisma.postShareToken.findUnique
			.mockResolvedValueOnce(shareRecord())
			.mockResolvedValueOnce({
				usedCount: 5,
				revokedAt: new Date(),
				expiresAt: new Date(Date.now() + 1000),
			});
		await expect(resolveSharedPost(RAW_TOKEN, emptyActor())).resolves.toEqual({
			status: "invalid",
		});

		prisma.postShareToken.findUnique
			.mockResolvedValueOnce(shareRecord())
			.mockResolvedValueOnce({
				usedCount: 5,
				revokedAt: null,
				expiresAt: new Date(Date.now() - 1000),
			});
		await expect(resolveSharedPost(RAW_TOKEN, emptyActor())).resolves.toEqual({
			status: "expired",
		});

		prisma.postShareToken.findUnique
			.mockResolvedValueOnce(shareRecord())
			.mockResolvedValueOnce({
				usedCount: 5,
				revokedAt: null,
				expiresAt: new Date(Date.now() + 60_000),
			});
		await expect(resolveSharedPost(RAW_TOKEN, emptyActor())).resolves.toEqual({
			status: "exhausted",
		});
	});

	test("signed-in visitors do not consume or enforce anonymous use limits", async () => {
		prisma.postShareToken.findUnique.mockResolvedValueOnce(
			shareRecord({ usedCount: 5, maxUses: 5 }),
		);

		const result = await resolveSharedPost(RAW_TOKEN, standardViewer);
		expect(result).toMatchObject({
			status: "ok",
			share: { remainingUses: 0, maxUses: 5 },
		});
		expect(prisma.postShareToken.updateMany).not.toHaveBeenCalled();
	});
});

describe("share token admin management", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
	});

	test("shareSeenCookieName is deterministic and hashed", () => {
		const name = shareSeenCookieName(RAW_TOKEN);
		expect(name).toBe(shareSeenCookieName(`  ${RAW_TOKEN}  `));
		expect(name.startsWith("dam_share_")).toBe(true);
		expect(name).toHaveLength("dam_share_".length + 16);
		expect(name).not.toContain(RAW_TOKEN);
		expect(shareSeenCookieName("b".repeat(32))).not.toBe(name);
	});

	test("admin endpoints require owner actor", async () => {
		await expect(
			listShareTokensForAdmin(standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(
			renewShareTokenById("share-1", standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(
			revokeShareTokenById("share-1", standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(
			deleteShareTokenById("share-1", standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
	});

	test("lists share tokens with computed statuses and clamps limit", async () => {
		const future = new Date(Date.now() + 60_000);
		const past = new Date(Date.now() - 60_000);
		prisma.postShareToken.findMany.mockResolvedValue([
			adminRow({ expiresAt: future }),
			adminRow({ id: "expired-id", expiresAt: past }),
			adminRow({ id: "exhausted-id", usedCount: 5, maxUses: 5 }),
			adminRow({ id: "revoked-id", revokedAt: new Date() }),
			adminRow({
				id: "private-id",
				post: {
					slug: "secret",
					title: "Secret",
					status: PostStatus.DRAFT,
					visibility: PostVisibility.PRIVATE,
				},
			}),
		]);

		const rows = await listShareTokensForAdmin(ownerActor, 1000);
		expect(prisma.postShareToken.findMany).toHaveBeenCalledWith({
			orderBy: { createdAt: "desc" },
			take: 500,
			include: expect.any(Object),
		});
		expect(rows.map((row) => row.status)).toEqual([
			"active",
			"expired",
			"exhausted",
			"revoked",
			"active",
		]);
		expect(rows[0]).toMatchObject({
			id: "share-1",
			shortId: "share-1",
			postSlug: "hello-world",
			postTitle: "Hello World",
			postStatus: "published",
			postVisibility: "public",
			postAvailable: true,
			remainingUses: 4,
			lastUsedAt: null,
			revokedAt: null,
		});
		expect(rows[0].expiresAt).toBe(future.toISOString());
		expect(rows[4]).toMatchObject({
			postSlug: "secret",
			postStatus: "draft",
			postVisibility: "private",
			postAvailable: false,
		});

		await listShareTokensForAdmin(ownerActor, 0);
		expect(prisma.postShareToken.findMany).toHaveBeenLastCalledWith(
			expect.objectContaining({ take: 1 }),
		);
	});

	test("renews share tokens with validation and optional reset", async () => {
		const expired = new Date(Date.now() - 86_400_000);
		prisma.postShareToken.findUnique.mockResolvedValueOnce(null);
		await expect(
			renewShareTokenById("missing", ownerActor),
		).resolves.toBeNull();

		prisma.postShareToken.findUnique.mockResolvedValueOnce(
			shareRecord({ revokedAt: new Date() }),
		);
		await expect(renewShareTokenById("share-1", ownerActor)).rejects.toThrow(
			"已撤销的分享令牌不能续期",
		);

		prisma.postShareToken.findUnique.mockResolvedValue(shareRecord());
		for (const expiresInDays of [0, 366, 1.5]) {
			await expect(
				renewShareTokenById("share-1", ownerActor, { expiresInDays }),
			).rejects.toThrow("续期天数需为 1-365 的整数");
		}

		prisma.postShareToken.update.mockResolvedValue(
			adminRow({
				usedCount: 0,
				expiresAt: new Date(Date.now() + 2 * 86_400_000),
			}),
		);
		const renewed = await renewShareTokenById("share-1", ownerActor, {
			expiresInDays: 2,
			resetUsedCount: true,
		});
		expect(renewed).toMatchObject({
			status: "active",
			usedCount: 0,
			remainingUses: 5,
		});
		expect(prisma.postShareToken.update).toHaveBeenCalledWith({
			where: { id: "share-1" },
			data: { expiresAt: expect.any(Date), usedCount: 0 },
			include: expect.any(Object),
		});

		prisma.postShareToken.findUnique.mockResolvedValueOnce(
			shareRecord({ expiresAt: expired }),
		);
		prisma.postShareToken.update.mockResolvedValue(adminRow());
		await renewShareTokenById("share-1", ownerActor, { expiresInDays: 3 });
		const baseCall = prisma.postShareToken.update.mock.calls.at(-1)?.[0] as {
			data: { expiresAt: Date };
		};
		const deltaDays =
			(baseCall.data.expiresAt.getTime() - Date.now()) / 86_400_000;
		expect(deltaDays).toBeGreaterThan(2.9);
		expect(deltaDays).toBeLessThanOrEqual(3);
	});

	test("revokes and deletes tokens by id", async () => {
		prisma.postShareToken.updateMany
			.mockResolvedValueOnce({ count: 0 })
			.mockResolvedValueOnce({ count: 1 });
		await expect(revokeShareTokenById("share-1", ownerActor)).resolves.toBe(
			false,
		);
		await expect(revokeShareTokenById("share-1", ownerActor)).resolves.toBe(
			true,
		);
		expect(prisma.postShareToken.updateMany).toHaveBeenLastCalledWith({
			where: { id: "share-1", revokedAt: null },
			data: { revokedAt: expect.any(Date) },
		});

		prisma.postShareToken.deleteMany
			.mockResolvedValueOnce({ count: 0 })
			.mockResolvedValueOnce({ count: 1 });
		await expect(deleteShareTokenById("share-1", ownerActor)).resolves.toBe(
			false,
		);
		await expect(deleteShareTokenById("share-1", ownerActor)).resolves.toBe(
			true,
		);
		expect(prisma.postShareToken.deleteMany).toHaveBeenLastCalledWith({
			where: { id: "share-1" },
		});
	});
});
