import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("#/modules/blog/infrastructure/markdown.server", () => ({
	parseMarkdown: rstest.fn(),
}));

rstest.mock("#/modules/media/infrastructure/cover.server", () => ({
	generateCoverBuffer: rstest.fn(),
}));

rstest.mock("#/modules/media/infrastructure/imagekit.server", () => ({
	uploadToImageKit: rstest.fn(),
	deleteImageKitFiles: rstest.fn(),
	listImageKitFolderFileIds: rstest.fn(),
	fetchImageKitText: rstest.fn(),
}));

rstest.mock("#/server/cache/redis.server", () => ({
	bumpBlogCacheVersion: rstest.fn(),
	cacheSetJson: rstest.fn(),
	getBlogCacheVersion: rstest.fn(),
}));

rstest.mock("#/server/db/mongo.server", () => ({
	getMongoCollection: rstest.fn(),
}));

rstest.mock("#/server/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { PostStatus, PostVisibility } from "#/generated/prisma/client";
import {
	type Actor,
	ActorForbiddenError,
} from "#/modules/auth/contracts/actor";
import {
	assertCanSavePost,
	deletePost,
	getEditablePostForActor,
	normalizeTags,
	parseImportedMarkdown,
	publishPost,
} from "#/modules/blog/application/publish.service.server";
import { parseMarkdown } from "#/modules/blog/infrastructure/markdown.server";
import { generateCoverBuffer } from "#/modules/media/infrastructure/cover.server";
import {
	deleteImageKitFiles,
	fetchImageKitText,
	listImageKitFolderFileIds,
	uploadToImageKit,
} from "#/modules/media/infrastructure/imagekit.server";
import {
	bumpBlogCacheVersion,
	cacheSetJson,
	getBlogCacheVersion,
} from "#/server/cache/redis.server";
import { getMongoCollection } from "#/server/db/mongo.server";
import { getPrisma } from "#/server/db/prisma.server";
import {
	emptyActor,
	ownerActor,
	standardViewer,
} from "../helpers/api-v1-route";

const parseMarkdownMock = rstest.mocked(parseMarkdown);
const generateCoverBufferMock = rstest.mocked(generateCoverBuffer);
const uploadToImageKitMock = rstest.mocked(uploadToImageKit);
const deleteImageKitFilesMock = rstest.mocked(deleteImageKitFiles);
const listImageKitFolderFileIdsMock = rstest.mocked(listImageKitFolderFileIds);
const fetchImageKitTextMock = rstest.mocked(fetchImageKitText);
const bumpBlogCacheVersionMock = rstest.mocked(bumpBlogCacheVersion);
const cacheSetJsonMock = rstest.mocked(cacheSetJson);
const getBlogCacheVersionMock = rstest.mocked(getBlogCacheVersion);
const getMongoCollectionMock = rstest.mocked(getMongoCollection);
const getPrismaMock = rstest.mocked(getPrisma);

interface PrismaMock {
	post: {
		findUnique: ReturnType<typeof rstest.fn>;
		upsert: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
		delete: ReturnType<typeof rstest.fn>;
	};
	postVersion: { upsert: ReturnType<typeof rstest.fn> };
	postCollaborator: {
		upsert: ReturnType<typeof rstest.fn>;
		deleteMany: ReturnType<typeof rstest.fn>;
		createMany: ReturnType<typeof rstest.fn>;
	};
	postShareToken: { updateMany: ReturnType<typeof rstest.fn> };
	mediaAsset: {
		findUnique: ReturnType<typeof rstest.fn>;
		upsert: ReturnType<typeof rstest.fn>;
		findMany: ReturnType<typeof rstest.fn>;
		deleteMany: ReturnType<typeof rstest.fn>;
	};
	$transaction: ReturnType<typeof rstest.fn>;
}

function createPrismaMock(): PrismaMock {
	const prisma: PrismaMock = {
		post: {
			findUnique: rstest.fn(),
			upsert: rstest.fn(),
			update: rstest.fn(),
			delete: rstest.fn(),
		},
		postVersion: { upsert: rstest.fn() },
		postCollaborator: {
			upsert: rstest.fn(),
			deleteMany: rstest.fn(),
			createMany: rstest.fn(),
		},
		postShareToken: { updateMany: rstest.fn() },
		mediaAsset: {
			findUnique: rstest.fn(),
			upsert: rstest.fn(),
			findMany: rstest.fn(),
			deleteMany: rstest.fn(),
		},
		$transaction: rstest.fn(),
	};
	prisma.postVersion.upsert.mockResolvedValue({});
	prisma.postCollaborator.upsert.mockResolvedValue({});
	prisma.postCollaborator.deleteMany.mockResolvedValue({ count: 0 });
	prisma.postCollaborator.createMany.mockResolvedValue({ count: 0 });
	prisma.postShareToken.updateMany.mockResolvedValue({ count: 0 });
	prisma.mediaAsset.upsert.mockResolvedValue({});
	prisma.mediaAsset.findUnique.mockResolvedValue(null);
	prisma.mediaAsset.findMany.mockResolvedValue([]);
	prisma.mediaAsset.deleteMany.mockResolvedValue({ count: 0 });
	prisma.post.upsert.mockResolvedValue({ id: "post-1" });
	prisma.post.update.mockResolvedValue({});
	prisma.$transaction.mockImplementation((operations: unknown[]) =>
		Promise.all(operations),
	);
	return prisma;
}

function mongoMock() {
	return {
		replaceOne: rstest.fn().mockResolvedValue({ modifiedCount: 1 }),
		findOne: rstest.fn().mockResolvedValue(null),
		deleteOne: rstest.fn().mockResolvedValue({ deletedCount: 1 }),
	};
}

function validInput(overrides: Record<string, unknown> = {}) {
	return {
		slug: "hello-world",
		title: "Hello World",
		description: "A short description",
		date: "2026-01-01",
		tags: [" React ", "ts"],
		status: "draft" as const,
		visibility: "public" as const,
		content: "# Hello\n\nBody content",
		...overrides,
	};
}

describe("publishPost", () => {
	let prisma: PrismaMock;
	let mongo: ReturnType<typeof mongoMock>;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		mongo = mongoMock();
		getMongoCollectionMock.mockResolvedValue(mongo as never);
		parseMarkdownMock.mockResolvedValue({
			html: "<p>rendered</p>",
			toc: [{ id: "hello", text: "Hello", level: 1 }],
		} as never);
		generateCoverBufferMock.mockResolvedValue({
			buffer: Buffer.from("generated-cover"),
			source: "fallback",
			prompt: "cover prompt",
			promptHash: "hash",
			promptSource: "local",
		});
		uploadToImageKitMock.mockImplementation(async (input) =>
			input.fileName.endsWith(".webp")
				? {
						filePath: "dam-blog-covers/hello-world/cover.webp",
						fileId: "cover-file-1",
					}
				: {
						filePath: "dam-blog-content/hello-world/post.md",
						fileId: "markdown-file-1",
					},
		);
		getBlogCacheVersionMock.mockResolvedValue("7");
		cacheSetJsonMock.mockResolvedValue(undefined);
		bumpBlogCacheVersionMock.mockResolvedValue(null);
	});

	test("requires a signed-in actor", async () => {
		await expect(
			publishPost(validInput() as never, { actor: emptyActor() }),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(prisma.post.findUnique).not.toHaveBeenCalled();
	});

	test("validates input schema before touching the database", async () => {
		for (const overrides of [
			{ slug: "Bad Slug" },
			{ title: "  " },
			{ description: "" },
			{ date: "2026/01/01" },
			{ content: "" },
			{
				tags: Array.from({ length: 31 }, (_, index) => `tag${index}`),
			},
		]) {
			await expect(
				publishPost(validInput(overrides) as never, { actor: ownerActor }),
			).rejects.toThrow("文章内容校验失败");
		}
		expect(prisma.post.findUnique).not.toHaveBeenCalled();
	});

	test("saves drafts to PostgreSQL and Mongo without uploading public assets", async () => {
		const result = await publishPost(validInput(), { actor: ownerActor });

		expect(result).toMatchObject({
			slug: "hello-world",
			status: "draft",
			visibility: "public",
			markdownPath: null,
			coverImagePath: null,
			url: "/blog/hello-world",
		});
		expect(result.version).toMatch(/^draft-/);
		expect(uploadToImageKitMock).not.toHaveBeenCalled();
		expect(generateCoverBufferMock).not.toHaveBeenCalled();
		expect(prisma.post.upsert).toHaveBeenCalledWith({
			where: { slug: "hello-world" },
			create: expect.objectContaining({
				status: PostStatus.DRAFT,
				visibility: PostVisibility.PUBLIC,
				markdownPath: null,
				authorUserId: "owner-1",
				submittedByUserId: null,
				submittedAt: null,
				tags: {
					create: [
						{
							tag: {
								connectOrCreate: {
									where: { slug: "react" },
									create: { slug: "react" },
								},
							},
						},
						{
							tag: {
								connectOrCreate: {
									where: { slug: "ts" },
									create: { slug: "ts" },
								},
							},
						},
					],
				},
			}),
			update: expect.objectContaining({ status: PostStatus.DRAFT }),
		});
		expect(mongo.replaceOne).toHaveBeenCalledWith(
			{ _id: "hello-world" },
			expect.objectContaining({
				status: "draft",
				visibility: "public",
				html: "<p>rendered</p>",
				toc: [{ id: "hello", text: "Hello", level: 1 }],
			}),
			{ upsert: true },
		);
		expect(bumpBlogCacheVersionMock).toHaveBeenCalled();
		expect(prisma.postCollaborator.upsert).toHaveBeenCalledWith({
			where: { postId_userId: { postId: "post-1", userId: "owner-1" } },
			create: expect.objectContaining({ role: "AUTHOR", sortOrder: 0 }),
			update: { role: "AUTHOR" },
		});
	});

	test("stores pending_review drafts with submitter metadata", async () => {
		const result = await publishPost(validInput({ status: "pending_review" }), {
			actor: standardViewer,
		});
		expect(result.status).toBe("pending_review");
		expect(result.version).toMatch(/^pending-/);
		expect(uploadToImageKitMock).not.toHaveBeenCalled();
		expect(prisma.post.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				create: expect.objectContaining({
					status: PostStatus.PENDING_REVIEW,
					submittedByUserId: "user-1",
					submittedAt: expect.any(Date),
					reviewNote: null,
				}),
				update: expect.objectContaining({
					status: PostStatus.PENDING_REVIEW,
					submittedByUserId: "user-1",
					reviewedByUserId: null,
					reviewedAt: null,
				}),
			}),
		);
	});

	test("publishes public posts: uploads generated cover and markdown, writes side effects and warms cache", async () => {
		const result = await publishPost(
			validInput({ status: "published", visibility: "public" }),
			{ actor: standardViewer },
		);

		expect(generateCoverBufferMock).toHaveBeenCalledWith(
			expect.objectContaining({
				slug: "hello-world",
				title: "Hello World",
				tags: ["react", "ts"],
			}),
		);
		expect(uploadToImageKitMock).toHaveBeenCalledTimes(2);
		expect(uploadToImageKitMock).toHaveBeenNthCalledWith(
			1,
			expect.objectContaining({
				folder: "/dam-blog-covers/hello-world",
				fileName: expect.stringMatching(/\.webp$/),
			}),
		);
		expect(uploadToImageKitMock).toHaveBeenNthCalledWith(
			2,
			expect.objectContaining({
				folder: "/dam-posts/hello-world",
				fileName: expect.stringMatching(/\.md$/),
			}),
		);
		expect(prisma.post.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				create: expect.objectContaining({
					status: PostStatus.PUBLISHED,
					visibility: PostVisibility.PUBLIC,
					markdownPath: "dam-blog-content/hello-world/post.md",
				}),
			}),
		);
		expect(prisma.$transaction).toHaveBeenCalledTimes(1);
		const sideEffects = prisma.$transaction.mock.calls[0][0] as unknown[];
		expect(sideEffects.length).toBe(3);
		expect(mongo.replaceOne).toHaveBeenCalledWith(
			{ _id: "hello-world" },
			expect.objectContaining({
				status: "published",
				visibility: "public",
				html: "<p>rendered</p>",
			}),
			{ upsert: true },
		);
		expect(bumpBlogCacheVersionMock).toHaveBeenCalled();
		expect(cacheSetJsonMock).toHaveBeenCalledWith(
			"blog:post:hello-world:v7:s4",
			expect.objectContaining({
				postVersion: result.version,
				post: expect.objectContaining({
					slug: "hello-world",
					title: "Hello World",
				}),
			}),
			3600,
		);
		expect(result).toMatchObject({
			slug: "hello-world",
			status: "published",
			visibility: "public",
			coverImagePath: "dam-blog-covers/hello-world/cover.webp",
			coverSource: "fallback",
			url: "/blog/hello-world",
		});
	});

	test("publishes private posts without public uploads and cleans previous assets/shares", async () => {
		prisma.mediaAsset.findMany.mockResolvedValue([
			{ fileId: "old-file-1" },
			{ fileId: null },
			{ fileId: "old-file-2" },
		]);
		deleteImageKitFilesMock.mockResolvedValue({
			deleted: ["old-file-1", "old-file-2"],
			errors: [],
		});

		const result = await publishPost(
			validInput({
				status: "published",
				visibility: "private",
				coverImage: "dam-blog-covers/local.webp",
			}),
			{ actor: ownerActor },
		);

		expect(uploadToImageKitMock).not.toHaveBeenCalled();
		expect(generateCoverBufferMock).not.toHaveBeenCalled();
		expect(result).toMatchObject({
			slug: "hello-world",
			status: "published",
			visibility: "private",
			markdownPath: null,
			coverImagePath: null,
			coverImageUrl: "",
			url: "/blog/hello-world",
		});
		expect(prisma.post.upsert).toHaveBeenCalledWith(
			expect.objectContaining({
				create: expect.objectContaining({
					visibility: PostVisibility.PRIVATE,
					markdownPath: null,
					coverImagePath: null,
				}),
			}),
		);
		expect(prisma.postShareToken.updateMany).toHaveBeenCalledWith({
			where: { postId: "post-1", revokedAt: null },
			data: { revokedAt: expect.any(Date) },
		});
		expect(deleteImageKitFilesMock).toHaveBeenCalledWith([
			"old-file-1",
			"old-file-2",
		]);
		expect(prisma.mediaAsset.deleteMany).toHaveBeenCalledWith({
			where: { ownerId: "hello-world" },
		});
		expect(mongo.replaceOne).toHaveBeenCalledWith(
			{ _id: "hello-world" },
			expect.objectContaining({ visibility: "private", status: "published" }),
			{ upsert: true },
		);
	});

	test("gracefully tolerates Mongo failures when upserting read model", async () => {
		mongo.replaceOne.mockRejectedValue(new Error("mongo down"));
		rstest.spyOn(console, "warn").mockImplementation(() => {});

		await expect(
			publishPost(validInput(), { actor: ownerActor }),
		).resolves.toMatchObject({ status: "draft" });
		expect(console.warn).toHaveBeenCalled();
	});

	test("skips detail cache warmup when cache is unavailable", async () => {
		getBlogCacheVersionMock.mockResolvedValue(null);
		await publishPost(validInput({ status: "published" }), {
			actor: ownerActor,
		});
		expect(cacheSetJsonMock).not.toHaveBeenCalled();
	});
});

describe("normalizeTags and parseImportedMarkdown", () => {
	test("normalizes tags from arrays and strings", () => {
		expect(normalizeTags([" React ", "TS", "", 123])).toEqual([
			"react",
			"ts",
			"123",
		]);
		expect(normalizeTags("React, TypeScript   Next")).toEqual([
			"react",
			"typescript",
			"next",
		]);
		expect(normalizeTags(null)).toEqual([]);
	});

	test("parses frontmatter and falls back to headings/filename", () => {
		const parsed = parseImportedMarkdown(
			"---\ntitle: Imported Title\ndate: 2026-02-03\ntags: [React, TS]\nvisibility: private\n---\n# Heading\n\nFirst paragraph.",
			"fallback.md",
		);
		expect(parsed).toMatchObject({
			slug: "heading",
			title: "Imported Title",
			date: "2026-02-03",
			tags: ["react", "ts"],
			visibility: "private",
			content: "# Heading\n\nFirst paragraph.",
		});

		const fallback = parseImportedMarkdown(
			"## Sub Heading\n\nText body",
			"My Post.md",
		);
		expect(fallback).toMatchObject({
			slug: "sub-heading",
			title: "Sub Heading",
			description: "Sub Heading",
		});
	});
});

describe("assertCanSavePost", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
	});

	test("requires a signed-in actor", async () => {
		await expect(
			assertCanSavePost(emptyActor(), "hello-world"),
		).rejects.toBeInstanceOf(ActorForbiddenError);
	});

	test("allows owners, permitted writers and collaborators to save", async () => {
		prisma.post.findUnique.mockResolvedValue(null);
		await expect(assertCanSavePost(ownerActor, "hello-world")).resolves.toEqual(
			{ existingAuthorUserId: null },
		);

		prisma.post.findUnique.mockResolvedValue({
			authorUserId: "user-1",
			collaborators: [],
		});
		await expect(
			assertCanSavePost(standardViewer, "hello-world"),
		).resolves.toEqual({ existingAuthorUserId: "user-1" });

		const collaborator: Actor = {
			...standardViewer,
			permissions: [],
		};
		prisma.post.findUnique.mockResolvedValue({
			authorUserId: "someone-else",
			collaborators: [{ userId: "user-1" }],
		});
		await expect(
			assertCanSavePost(collaborator, "hello-world"),
		).resolves.toEqual({ existingAuthorUserId: "someone-else" });
	});

	test("rejects writers without permission or editing other authors' posts", async () => {
		prisma.post.findUnique.mockResolvedValue(null);
		await expect(
			assertCanSavePost({ ...standardViewer, permissions: [] }, "hello-world"),
		).rejects.toBeInstanceOf(ActorForbiddenError);

		prisma.post.findUnique.mockResolvedValue({
			authorUserId: "someone-else",
			collaborators: [],
		});
		await expect(
			assertCanSavePost(standardViewer, "hello-world"),
		).rejects.toThrow("只能编辑自己的文章");
	});
});

describe("getEditablePostForActor", () => {
	let prisma: PrismaMock;
	let mongo: ReturnType<typeof mongoMock>;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		mongo = mongoMock();
		getMongoCollectionMock.mockResolvedValue(mongo as never);
		fetchImageKitTextMock.mockResolvedValue(null);
	});

	test("returns null when metadata is missing or actor cannot read drafts", async () => {
		prisma.post.findUnique.mockResolvedValueOnce(null);
		await expect(
			getEditablePostForActor("missing", ownerActor),
		).resolves.toBeNull();

		prisma.post.findUnique.mockResolvedValueOnce({
			authorUserId: "someone-else",
			collaborators: [],
		});
		await expect(
			getEditablePostForActor("hello-world", standardViewer),
		).resolves.toBeNull();
	});

	test("returns source markdown for owners and collaborators", async () => {
		prisma.post.findUnique
			.mockResolvedValueOnce({
				authorUserId: "someone-else",
				collaborators: [{ userId: "user-1" }],
			})
			.mockResolvedValueOnce({
				slug: "hello-world",
				title: "Fallback Title",
				description: "Fallback desc",
				publishedDate: new Date("2026-01-01T00:00:00.000Z"),
				status: PostStatus.DRAFT,
				visibility: PostVisibility.PRIVATE,
				coverImagePath: null,
				markdownPath: null,
				authorUserId: "someone-else",
				submittedByUserId: null,
				submittedAt: null,
				reviewNote: null,
				translations: [],
				tags: [],
			});
		mongo.findOne.mockResolvedValue({
			sourceMarkdown:
				"---\ntitle: Mongo Title\ndate: 2026-03-04\n---\nMongo body content",
		});

		const editable = await getEditablePostForActor(
			"hello-world",
			standardViewer,
		);
		expect(editable).toMatchObject({
			slug: "hello-world",
			title: "Mongo Title",
			date: "2026-03-04",
			status: "draft",
			visibility: "private",
			authorUserId: "someone-else",
		});
	});

	test("falls back to ImageKit markdown and then to PostgreSQL fields", async () => {
		prisma.post.findUnique
			.mockResolvedValueOnce({
				authorUserId: "user-1",
				collaborators: [],
			})
			.mockResolvedValueOnce({
				slug: "hello-world",
				title: "DB Title",
				description: "DB desc",
				publishedDate: new Date("2026-01-01T00:00:00.000Z"),
				status: PostStatus.PUBLISHED,
				visibility: PostVisibility.PUBLIC,
				coverImagePath: "dam-blog-covers/hello-world/cover.webp",
				markdownPath: "dam-blog-content/hello-world/post.md",
				authorUserId: "user-1",
				submittedByUserId: null,
				submittedAt: null,
				reviewNote: null,
				translations: [
					{ locale: "en", title: "EN Title", description: "EN desc" },
				],
				tags: [{ tag: { slug: "react" } }],
			});
		fetchImageKitTextMock.mockResolvedValue(
			"---\ntitle: IK Title\n---\nIK body",
		);

		const fromIk = await getEditablePostForActor("hello-world", standardViewer);
		expect(fetchImageKitTextMock).toHaveBeenCalledWith(
			"dam-blog-content/hello-world/post.md",
		);
		expect(fromIk).toMatchObject({
			slug: "hello-world",
			title: "IK Title",
			titleEn: "EN Title",
		});

		prisma.post.findUnique
			.mockResolvedValueOnce({
				authorUserId: "user-1",
				collaborators: [],
			})
			.mockResolvedValueOnce({
				slug: "hello-world",
				title: "DB Title",
				description: "DB desc",
				publishedDate: new Date("2026-01-01T00:00:00.000Z"),
				status: PostStatus.PUBLISHED,
				visibility: PostVisibility.PUBLIC,
				coverImagePath: null,
				markdownPath: null,
				authorUserId: "user-1",
				submittedByUserId: null,
				submittedAt: null,
				reviewNote: null,
				translations: [],
				tags: [{ tag: { slug: "react" } }],
			});
		fetchImageKitTextMock.mockResolvedValue(null);
		const fromDb = await getEditablePostForActor("hello-world", standardViewer);
		expect(fromDb).toMatchObject({
			slug: "hello-world",
			title: "DB Title",
			description: "DB desc",
			date: "2026-01-01",
			tags: ["react"],
		});
	});
});

describe("deletePost", () => {
	let prisma: PrismaMock;
	let mongo: ReturnType<typeof mongoMock>;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		mongo = mongoMock();
		getMongoCollectionMock.mockResolvedValue(mongo as never);
		prisma.post.findUnique.mockResolvedValue({
			id: "post-1",
			slug: "hello-world",
			authorUserId: "user-1",
			status: PostStatus.DRAFT,
			visibility: PostVisibility.PRIVATE,
			versions: [],
		});
		prisma.mediaAsset.findMany.mockResolvedValue([{ fileId: "asset-file-1" }]);
		listImageKitFolderFileIdsMock.mockResolvedValue(["folder-file-1"]);
		deleteImageKitFilesMock.mockResolvedValue({
			deleted: ["asset-file-1", "folder-file-1"],
			errors: [],
		});
		bumpBlogCacheVersionMock.mockResolvedValue(null);
	});

	test("returns null when the post does not exist", async () => {
		prisma.post.findUnique.mockResolvedValue(null);
		await expect(deletePost("missing", ownerActor)).resolves.toBeNull();
		expect(prisma.$transaction).not.toHaveBeenCalled();
	});

	test("rejects anonymous and non-owner deletion of public published posts", async () => {
		await expect(
			deletePost("hello-world", emptyActor()),
		).rejects.toBeInstanceOf(ActorForbiddenError);

		prisma.post.findUnique.mockResolvedValue({
			id: "post-1",
			slug: "hello-world",
			authorUserId: "user-1",
			status: PostStatus.PUBLISHED,
			visibility: PostVisibility.PUBLIC,
			versions: [],
		});
		await expect(
			deletePost("hello-world", {
				...standardViewer,
				permissions: [],
			}),
		).rejects.toThrow("已公开文章需要站长或 posts:delete 权限才能删除");
		await expect(deletePost("hello-world", ownerActor)).resolves.toMatchObject({
			deletedFiles: 2,
			warnings: [],
		});
	});

	test("deletes DB rows, Mongo document, cache and ImageKit files with deduplicated ids", async () => {
		listImageKitFolderFileIdsMock.mockResolvedValue([
			"asset-file-1",
			"folder-file-1",
		]);
		const result = await deletePost("Hello-World", ownerActor);

		expect(prisma.post.findUnique).toHaveBeenCalledWith({
			where: { slug: "hello-world" },
			include: { versions: true },
		});
		expect(prisma.$transaction).toHaveBeenCalledTimes(1);
		expect(prisma.post.delete).toHaveBeenCalledWith({
			where: { slug: "hello-world" },
		});
		expect(prisma.mediaAsset.deleteMany).toHaveBeenCalledWith({
			where: { ownerId: "hello-world" },
		});
		expect(mongo.deleteOne).toHaveBeenCalledWith({ _id: "hello-world" });
		expect(bumpBlogCacheVersionMock).toHaveBeenCalled();
		expect(listImageKitFolderFileIdsMock).toHaveBeenCalledWith(
			"/dam-posts/hello-world",
		);
		expect(listImageKitFolderFileIdsMock).toHaveBeenCalledWith(
			"/dam-blog-covers/hello-world",
		);
		expect(deleteImageKitFilesMock).toHaveBeenCalledWith([
			"asset-file-1",
			"folder-file-1",
		]);
		expect(result).toEqual({
			slug: "hello-world",
			deletedFiles: 2,
			warnings: [],
		});
	});

	test("collects warnings for Mongo/ImageKit failures without throwing", async () => {
		mongo.deleteOne.mockRejectedValue(new Error("mongo boom"));
		listImageKitFolderFileIdsMock.mockRejectedValue(new Error("list boom"));
		deleteImageKitFilesMock.mockResolvedValue({
			deleted: [],
			errors: ["delete boom"],
		});

		const result = await deletePost("hello-world", ownerActor);
		if (!result) throw new Error("expected delete result");
		expect(result.warnings).toEqual(
			expect.arrayContaining([
				expect.stringContaining("MongoDB 清理失败"),
				expect.stringContaining("ImageKit 列表失败"),
				"delete boom",
			]),
		);
		expect(result.deletedFiles).toBe(0);
	});
});
