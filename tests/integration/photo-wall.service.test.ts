import { beforeEach, describe, expect, rstest, test } from "@rstest/core";
import sharp from "sharp";

rstest.mock("#/server/cache/redis.server", () => ({
	cacheGetJson: rstest.fn(),
	cacheSetJson: rstest.fn(),
	deleteCacheKey: rstest.fn(),
}));

rstest.mock("#/server/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

rstest.mock("#/modules/media/infrastructure/imagekit.server", () => ({
	isImageKitConfigured: rstest.fn(),
	uploadToImageKit: rstest.fn(),
	deleteImageKitFiles: rstest.fn(),
}));

import {
	type Actor,
	ActorForbiddenError,
} from "#/modules/auth/contracts/actor";
import {
	deleteImageKitFiles,
	isImageKitConfigured,
	uploadToImageKit,
} from "#/modules/media/infrastructure/imagekit.server";
import {
	addPhotoSetItemForActor,
	createPhotoForActor,
	createPhotoSetForActor,
	deletePhotoForActor,
	deletePhotoSetForActor,
	getAdminPhotoWall,
	getPublicPhotoWall,
	reorderPhotoSetItemsForActor,
	reorderPhotosForActor,
	reorderPhotoWallEntriesForActor,
	updatePhotoForActor,
	updatePhotoSetForActor,
} from "#/modules/photos/application/photo-wall.service.server";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "#/server/cache/redis.server";
import { getPrisma } from "#/server/db/prisma.server";
import { ownerActor, standardViewer } from "../helpers/api-v1-route";

const cacheGetJsonMock = rstest.mocked(cacheGetJson);
const cacheSetJsonMock = rstest.mocked(cacheSetJson);
const deleteCacheKeyMock = rstest.mocked(deleteCacheKey);
const getPrismaMock = rstest.mocked(getPrisma);
const isImageKitConfiguredMock = rstest.mocked(isImageKitConfigured);
const uploadToImageKitMock = rstest.mocked(uploadToImageKit);
const deleteImageKitFilesMock = rstest.mocked(deleteImageKitFiles);

const primaryOwner: Actor = ownerActor;
const promotedOwner: Actor = {
	...ownerActor,
	userId: "owner-2",
	login: "other-owner",
	isPrimaryOwner: false,
};

interface PrismaMock {
	photoWallItem: {
		findMany: ReturnType<typeof rstest.fn>;
		findUnique: ReturnType<typeof rstest.fn>;
		create: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
		updateMany: ReturnType<typeof rstest.fn>;
		deleteMany: ReturnType<typeof rstest.fn>;
		aggregate: ReturnType<typeof rstest.fn>;
		count: ReturnType<typeof rstest.fn>;
	};
	photoSet: {
		findMany: ReturnType<typeof rstest.fn>;
		findUnique: ReturnType<typeof rstest.fn>;
		create: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
		deleteMany: ReturnType<typeof rstest.fn>;
		aggregate: ReturnType<typeof rstest.fn>;
	};
	$transaction: ReturnType<typeof rstest.fn>;
}

function createPrismaMock(): PrismaMock {
	const prisma: PrismaMock = {
		photoWallItem: {
			findMany: rstest.fn(),
			findUnique: rstest.fn(),
			create: rstest.fn(),
			update: rstest.fn(),
			updateMany: rstest.fn(),
			deleteMany: rstest.fn(),
			aggregate: rstest.fn(),
			count: rstest.fn(),
		},
		photoSet: {
			findMany: rstest.fn(),
			findUnique: rstest.fn(),
			create: rstest.fn(),
			update: rstest.fn(),
			deleteMany: rstest.fn(),
			aggregate: rstest.fn(),
		},
		$transaction: rstest.fn(),
	};
	prisma.$transaction.mockImplementation((operations: unknown[]) =>
		Promise.all(operations),
	);
	prisma.photoWallItem.update.mockResolvedValue({});
	prisma.photoWallItem.updateMany.mockResolvedValue({ count: 1 });
	prisma.photoSet.update.mockResolvedValue({});
	prisma.photoSet.findMany.mockResolvedValue([]);
	prisma.photoSet.aggregate.mockResolvedValue({
		_max: { sortOrder: null },
	});
	prisma.photoSet.findUnique.mockResolvedValue(null);
	prisma.photoWallItem.findMany.mockResolvedValue([]);
	return prisma;
}

function photoRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "photo-1",
		setId: null,
		fileId: "file-1",
		imagePath: "dam-photos/photo-1/hash.webp",
		width: 1200,
		height: 800,
		title: "晚霞",
		titleEn: "Sunset",
		caption: "夏天的风",
		captionEn: "Summer breeze",
		alt: "粉色天空",
		altEn: "Pink sky",
		takenAt: "2025-08",
		location: "重庆",
		locationEn: "Chongqing",
		tags: ["旅行", 42, "夜景"],
		layout: "auto",
		accent: "sakura",
		pinned: false,
		visible: true,
		sortOrder: 0,
		metadata: {},
		updatedBy: "owner-1",
		createdAt: new Date("2025-08-01T00:00:00.000Z"),
		updatedAt: new Date("2025-08-02T00:00:00.000Z"),
		...overrides,
	};
}

function photoSetRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "set-1",
		title: "海边的一天",
		titleEn: "A day by the sea",
		caption: "从早到晚",
		captionEn: "Morning to night",
		takenAt: "2025-07",
		location: "厦门",
		locationEn: "Xiamen",
		tags: ["旅行", "夏天"],
		accent: "mint",
		pinned: false,
		visible: true,
		sortOrder: 1,
		metadata: {},
		updatedBy: "owner-1",
		createdAt: new Date("2025-07-01T00:00:00.000Z"),
		updatedAt: new Date("2025-07-02T00:00:00.000Z"),
		...overrides,
	};
}

async function makePngDataUrl(width = 4, height = 3): Promise<string> {
	const buffer = await sharp({
		create: {
			width,
			height,
			channels: 3,
			background: { r: 244, g: 184, b: 204 },
		},
	})
		.png()
		.toBuffer();
	return "data:image/png;base64," + buffer.toString("base64");
}

let prisma: PrismaMock;

beforeEach(() => {
	rstest.clearAllMocks();
	prisma = createPrismaMock();
	getPrismaMock.mockReturnValue(prisma as never);
	cacheGetJsonMock.mockResolvedValue(null as never);
	cacheSetJsonMock.mockResolvedValue(undefined as never);
	deleteCacheKeyMock.mockResolvedValue(undefined as never);
	isImageKitConfiguredMock.mockReturnValue(true);
	uploadToImageKitMock.mockResolvedValue({
		fileId: "file-1",
		filePath: "dam-photos/photo-1/hash.webp",
	} as never);
	deleteImageKitFilesMock.mockResolvedValue({
		deleted: [],
		errors: [],
	} as never);
});

describe("getPublicPhotoWall", () => {
	test("returns cached entries without querying PostgreSQL", async () => {
		const cached = [{ kind: "photo", item: { id: "photo-1" } }];
		cacheGetJsonMock.mockResolvedValue(cached as never);

		const result = await getPublicPhotoWall();

		expect(result).toBe(cached);
		expect(getPrismaMock).not.toHaveBeenCalled();
		expect(prisma.photoWallItem.findMany).not.toHaveBeenCalled();
	});

	test("maps rows, builds entries and writes the v2 cache on miss", async () => {
		prisma.photoWallItem.findMany.mockResolvedValue([
			photoRow({ width: 800, height: 1200, layout: "auto" }),
		] as never);

		const result = await getPublicPhotoWall();

		expect(prisma.photoSet.findMany).toHaveBeenCalledWith({
			where: { visible: true },
			orderBy: [
				{ pinned: "desc" },
				{ sortOrder: "asc" },
				{ takenAt: "desc" },
				{ createdAt: "desc" },
			],
		});
		expect(prisma.photoWallItem.findMany).toHaveBeenCalledWith({
			where: { visible: true },
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		});
		expect(result).toHaveLength(1);
		const entry = result[0];
		expect(entry?.kind).toBe("photo");
		if (entry?.kind !== "photo") throw new Error("expected photo entry");
		expect(entry.item).toMatchObject({
			id: "photo-1",
			setId: null,
			tags: ["旅行", "夜景"],
			span: "tall",
			thumbUrl: expect.stringContaining(
				"/dam-photos/photo-1/hash.webp?tr=w-700,q-82",
			),
			largeUrl: expect.stringContaining(
				"/dam-photos/photo-1/hash.webp?tr=w-1800,q-86",
			),
			createdAt: "2025-08-01T00:00:00.000Z",
			updatedAt: "2025-08-02T00:00:00.000Z",
		});
		expect(cacheSetJsonMock).toHaveBeenCalledWith(
			"site:photo-wall:v2",
			result,
			300,
		);
	});

	test("groups a shared set into one entry and sorts entries together", async () => {
		prisma.photoSet.findMany.mockResolvedValue([
			photoSetRow({ id: "set-1", sortOrder: 2, pinned: false }),
		] as never);
		prisma.photoWallItem.findMany.mockResolvedValue([
			photoRow({ id: "pinned", sortOrder: 9, pinned: true }),
			photoRow({ id: "set-b", setId: "set-1", sortOrder: 1 }),
			photoRow({ id: "set-a", setId: "set-1", sortOrder: 0 }),
		] as never);

		const result = await getPublicPhotoWall();

		expect(result.map((entry) => entry.kind)).toEqual(["photo", "set"]);
		const setEntry = result[1];
		expect(setEntry?.kind).toBe("set");
		if (setEntry?.kind !== "set") throw new Error("expected set entry");
		expect(setEntry.set.id).toBe("set-1");
		expect(setEntry.items.map((item) => item.id)).toEqual(["set-a", "set-b"]);
	});

	test("skips empty sets and drops items whose set is missing", async () => {
		prisma.photoSet.findMany.mockResolvedValue([
			photoSetRow({ id: "empty-set" }),
		] as never);
		prisma.photoWallItem.findMany.mockResolvedValue([
			photoRow({ id: "orphan", setId: "missing-set" }),
		] as never);

		const result = await getPublicPhotoWall();

		expect(result).toEqual([]);
	});

	test("falls back to an empty list when PostgreSQL fails", async () => {
		const warnSpy = rstest.spyOn(console, "warn").mockImplementation(() => {});
		prisma.photoWallItem.findMany.mockRejectedValue(
			new Error("connection lost") as never,
		);

		await expect(getPublicPhotoWall()).resolves.toEqual([]);
		expect(warnSpy).toHaveBeenCalled();
		warnSpy.mockRestore();
	});
});

describe("getAdminPhotoWall", () => {
	test("rejects non-primary owners", async () => {
		await expect(getAdminPhotoWall(standardViewer)).rejects.toBeInstanceOf(
			ActorForbiddenError,
		);
		await expect(getAdminPhotoWall(promotedOwner)).rejects.toBeInstanceOf(
			ActorForbiddenError,
		);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("returns all entries including hidden ones for the primary owner", async () => {
		prisma.photoWallItem.findMany.mockResolvedValue([
			photoRow({ visible: false }),
		] as never);

		const result = await getAdminPhotoWall(primaryOwner);

		expect(prisma.photoWallItem.findMany).toHaveBeenCalledWith({
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		});
		expect(prisma.photoSet.findMany).toHaveBeenCalledWith({
			orderBy: [
				{ pinned: "desc" },
				{ sortOrder: "asc" },
				{ takenAt: "desc" },
				{ createdAt: "desc" },
			],
		});
		const entry = result[0];
		expect(entry?.kind).toBe("photo");
		if (entry?.kind !== "photo") throw new Error("expected photo entry");
		expect(entry.item.visible).toBe(false);
	});
});

describe("createPhotoForActor", () => {
	test("rejects non-primary owners before parsing input", async () => {
		await expect(
			createPhotoForActor({ dataUrl: "anything" }, standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(isImageKitConfiguredMock).not.toHaveBeenCalled();
	});

	test("rejects invalid payloads", async () => {
		await expect(createPhotoForActor(null, primaryOwner)).rejects.toThrow(
			"照片参数无效",
		);
		await expect(createPhotoForActor([], primaryOwner)).rejects.toThrow(
			"照片参数无效",
		);
		await expect(
			createPhotoForActor({ dataUrl: "   " }, primaryOwner),
		).rejects.toThrow("请选择要上传的照片");
		await expect(
			createPhotoForActor({ dataUrl: "not-a-data-url" }, primaryOwner),
		).rejects.toThrow("仅支持 WebP / PNG / JPEG 图片");
		await expect(
			createPhotoForActor(
				{ dataUrl: "data:image/gif;base64,AAAA" },
				primaryOwner,
			),
		).rejects.toThrow("仅支持 WebP / PNG / JPEG 图片");
		await expect(
			createPhotoForActor(
				{ dataUrl: await makePngDataUrl(), takenAt: "2025-13" },
				primaryOwner,
			),
		).rejects.toThrow("拍摄日期格式必须为");
	});

	test("requires ImageKit to be configured", async () => {
		isImageKitConfiguredMock.mockReturnValue(false);

		await expect(
			createPhotoForActor({ dataUrl: await makePngDataUrl() }, primaryOwner),
		).rejects.toThrow("ImageKit 未配置");
		expect(uploadToImageKitMock).not.toHaveBeenCalled();
	});

	test("rejects buffers that cannot be decoded as an image", async () => {
		const bogus =
			"data:image/png;base64," + Buffer.from("not-an-image").toString("base64");

		await expect(
			createPhotoForActor({ dataUrl: bogus }, primaryOwner),
		).rejects.toThrow("无法解析照片");
		expect(uploadToImageKitMock).not.toHaveBeenCalled();
	});

	test("processes the image, uploads it, stores metadata and clears the cache", async () => {
		prisma.photoWallItem.aggregate.mockResolvedValue({
			_max: { sortOrder: 4 },
		} as never);
		prisma.photoWallItem.create.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) =>
				photoRow({
					...data,
					width: 4,
					height: 3,
					tags: ["旅行", "夜景"],
					createdAt: new Date("2025-08-01T00:00:00.000Z"),
					updatedAt: new Date("2025-08-02T00:00:00.000Z"),
				}),
		);

		const result = await createPhotoForActor(
			{
				dataUrl: await makePngDataUrl(),
				fileName: "sunset.png",
				title: "  晚霞  ",
				titleEn: "Sunset",
				tags: ["旅行", "旅行", "夜景"],
				takenAt: "2025-08",
				layout: "wide",
				accent: "mint",
				pinned: true,
				visible: true,
			},
			primaryOwner,
		);

		const uploadInput = uploadToImageKitMock.mock.calls[0]?.[0] as {
			file: Buffer;
			fileName: string;
			folder: string;
			tags: string[];
		};
		expect(uploadInput.file).toBeInstanceOf(Buffer);
		expect(uploadInput.folder).toMatch(/^\/dam-photos\/[0-9a-f-]{36}$/);
		expect(uploadInput.fileName).toMatch(/^[0-9a-f]{12}\.webp$/);
		expect(uploadInput.tags).toEqual(["photo-wall"]);

		const createInput = prisma.photoWallItem.create.mock.calls[0]?.[0] as {
			data: Record<string, unknown>;
		};
		expect(createInput.data).toMatchObject({
			fileId: "file-1",
			imagePath: "dam-photos/photo-1/hash.webp",
			width: 4,
			height: 3,
			title: "晚霞",
			titleEn: "Sunset",
			tags: ["旅行", "夜景"],
			takenAt: "2025-08",
			layout: "wide",
			accent: "mint",
			pinned: true,
			visible: true,
			sortOrder: 5,
			updatedBy: "owner-1",
			metadata: { originalFilename: "sunset.png", mimeType: "image/webp" },
		});
		expect(createInput.data.id).toMatch(/^[0-9a-f-]{36}$/);
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
		expect(result.id).toBe(createInput.data.id);
		expect(result).toMatchObject({
			width: 4,
			height: 3,
			span: "wide",
			tags: ["旅行", "夜景"],
		});
	});

	test("falls back to the computed path when upload returns no filePath", async () => {
		uploadToImageKitMock.mockResolvedValue({
			fileId: "file-1",
			filePath: "",
		} as never);
		prisma.photoWallItem.aggregate.mockResolvedValue({
			_max: { sortOrder: null },
		} as never);
		prisma.photoWallItem.create.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) =>
				photoRow({ ...data, tags: [] }),
		);

		await createPhotoForActor(
			{ dataUrl: await makePngDataUrl() },
			primaryOwner,
		);

		const uploadInput = uploadToImageKitMock.mock.calls[0]?.[0] as {
			fileName: string;
		};
		const createInput = prisma.photoWallItem.create.mock.calls[0]?.[0] as {
			data: Record<string, unknown>;
		};
		expect(createInput.data.sortOrder).toBe(0);
		expect(createInput.data.imagePath).toBe(
			`dam-photos/${String(createInput.data.id)}/${uploadInput.fileName}`,
		);
	});

	test("deletes the uploaded file when the database write fails", async () => {
		prisma.photoWallItem.aggregate.mockResolvedValue({
			_max: { sortOrder: 0 },
		} as never);
		prisma.photoWallItem.create.mockRejectedValue(
			new Error("database down") as never,
		);

		await expect(
			createPhotoForActor({ dataUrl: await makePngDataUrl() }, primaryOwner),
		).rejects.toThrow("database down");
		expect(deleteImageKitFilesMock).toHaveBeenCalledWith(["file-1"]);
		expect(deleteCacheKeyMock).not.toHaveBeenCalled();
	});

	test("keeps the original error when rollback cleanup fails", async () => {
		prisma.photoWallItem.aggregate.mockResolvedValue({
			_max: { sortOrder: 0 },
		} as never);
		prisma.photoWallItem.create.mockRejectedValue(
			new Error("database down") as never,
		);
		deleteImageKitFilesMock.mockRejectedValue(
			new Error("cleanup failed") as never,
		);

		await expect(
			createPhotoForActor({ dataUrl: await makePngDataUrl() }, primaryOwner),
		).rejects.toThrow("database down");
	});
});

describe("updatePhotoForActor", () => {
	test("rejects non-primary owners and invalid input", async () => {
		await expect(
			updatePhotoForActor("photo-1", { title: "x" }, standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(
			updatePhotoForActor("   ", { title: "x" }, primaryOwner),
		).rejects.toThrow("照片 ID 无效");
		await expect(
			updatePhotoForActor("photo-1", { takenAt: "bad" }, primaryOwner),
		).rejects.toThrow("拍摄日期格式必须为");
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("throws when the photo does not exist", async () => {
		prisma.photoWallItem.findUnique.mockResolvedValue(null as never);

		await expect(
			updatePhotoForActor("photo-1", { title: "x" }, primaryOwner),
		).rejects.toThrow("照片不存在");
		expect(prisma.photoWallItem.update).not.toHaveBeenCalled();
	});

	test("updates metadata fields, normalizes tags and clears the cache", async () => {
		prisma.photoWallItem.findUnique.mockResolvedValue(photoRow() as never);
		prisma.photoWallItem.update.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) =>
				photoRow({
					...data,
					tags: ["夏天", "海边"],
					visible: false,
					updatedAt: new Date("2025-09-01T00:00:00.000Z"),
				}),
		);

		const result = await updatePhotoForActor(
			"photo-1",
			{
				title: "海风",
				caption: "第一次看海",
				location: "厦门",
				tags: ["夏天", "夏天", "海边"],
				takenAt: " 2025-07 ",
				layout: "tall",
				accent: "butter",
				pinned: true,
				visible: false,
			},
			primaryOwner,
		);

		const updateInput = prisma.photoWallItem.update.mock.calls[0]?.[0] as {
			where: { id: string };
			data: Record<string, unknown>;
		};
		expect(updateInput.where).toEqual({ id: "photo-1" });
		expect(updateInput.data).toMatchObject({
			title: "海风",
			caption: "第一次看海",
			location: "厦门",
			tags: ["夏天", "海边"],
			takenAt: "2025-07",
			layout: "tall",
			accent: "butter",
			pinned: true,
			visible: false,
			updatedBy: "owner-1",
		});
		expect(updateInput.data).not.toHaveProperty("imagePath");
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
		expect(result).toMatchObject({
			title: "海风",
			visible: false,
			span: "tall",
			tags: ["夏天", "海边"],
		});
	});
});

describe("deletePhotoForActor", () => {
	test("rejects non-primary owners", async () => {
		await expect(
			deletePhotoForActor("photo-1", promotedOwner),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("returns false for invalid ids or missing rows", async () => {
		await expect(deletePhotoForActor("  ", primaryOwner)).resolves.toBe(false);
		prisma.photoWallItem.findUnique.mockResolvedValue(null as never);
		await expect(deletePhotoForActor("missing", primaryOwner)).resolves.toBe(
			false,
		);
		expect(prisma.photoWallItem.deleteMany).not.toHaveBeenCalled();
		expect(deleteCacheKeyMock).not.toHaveBeenCalled();
	});

	test("deletes the row, clears the cache and removes the ImageKit file", async () => {
		prisma.photoWallItem.findUnique.mockResolvedValue(photoRow() as never);

		await expect(deletePhotoForActor("photo-1", primaryOwner)).resolves.toBe(
			true,
		);
		expect(prisma.photoWallItem.deleteMany).toHaveBeenCalledWith({
			where: { id: "photo-1" },
		});
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
		expect(deleteImageKitFilesMock).toHaveBeenCalledWith(["file-1"]);
	});

	test("skips ImageKit cleanup when there is no file id", async () => {
		prisma.photoWallItem.findUnique.mockResolvedValue(
			photoRow({ fileId: null }) as never,
		);

		await expect(deletePhotoForActor("photo-1", primaryOwner)).resolves.toBe(
			true,
		);
		expect(deleteImageKitFilesMock).not.toHaveBeenCalled();
	});

	test("warns but still returns true when ImageKit cleanup fails", async () => {
		const warnSpy = rstest.spyOn(console, "warn").mockImplementation(() => {});
		prisma.photoWallItem.findUnique.mockResolvedValue(photoRow() as never);
		deleteImageKitFilesMock.mockRejectedValue(
			new Error("imagekit down") as never,
		);

		await expect(deletePhotoForActor("photo-1", primaryOwner)).resolves.toBe(
			true,
		);
		expect(warnSpy).toHaveBeenCalled();
		warnSpy.mockRestore();
	});
});

describe("reorderPhotosForActor", () => {
	test("rejects non-primary owners", async () => {
		await expect(
			reorderPhotosForActor(["photo-1"], standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("returns false for empty or unusable id lists", async () => {
		await expect(reorderPhotosForActor([], primaryOwner)).resolves.toBe(false);
		await expect(
			reorderPhotosForActor(["", 123 as never], primaryOwner),
		).resolves.toBe(false);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("removes duplicates and updates sortOrder in one transaction", async () => {
		await expect(
			reorderPhotosForActor(["photo-2", "photo-1", "photo-2"], primaryOwner),
		).resolves.toBe(true);

		expect(prisma.$transaction).toHaveBeenCalledTimes(1);
		expect(prisma.photoWallItem.update).toHaveBeenNthCalledWith(1, {
			where: { id: "photo-2" },
			data: { sortOrder: 0 },
		});
		expect(prisma.photoWallItem.update).toHaveBeenNthCalledWith(2, {
			where: { id: "photo-1" },
			data: { sortOrder: 1 },
		});
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
	});
});

describe("createPhotoSetForActor", () => {
	test("rejects non-primary owners before parsing input", async () => {
		await expect(
			createPhotoSetForActor({ title: "x" }, standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("rejects invalid payloads", async () => {
		await expect(createPhotoSetForActor(null, primaryOwner)).rejects.toThrow(
			"照片集参数无效",
		);
		await expect(
			createPhotoSetForActor({ takenAt: "2025-13" }, primaryOwner),
		).rejects.toThrow("拍摄日期格式必须为");
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("creates the set, uses the shared next sortOrder and clears the cache", async () => {
		prisma.photoWallItem.aggregate.mockResolvedValue({
			_max: { sortOrder: 2 },
		} as never);
		prisma.photoSet.aggregate.mockResolvedValue({
			_max: { sortOrder: 5 },
		} as never);
		prisma.photoSet.create.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) => photoSetRow(data),
		);

		const result = await createPhotoSetForActor(
			{
				title: "  海边的一天  ",
				titleEn: "A day by the sea",
				tags: ["旅行", "旅行", "夏天"],
				takenAt: "2025-07",
				accent: "mint",
				pinned: true,
				visible: true,
			},
			primaryOwner,
		);

		const createInput = prisma.photoSet.create.mock.calls[0]?.[0] as {
			data: Record<string, unknown>;
		};
		expect(createInput.data).toMatchObject({
			title: "海边的一天",
			titleEn: "A day by the sea",
			tags: ["旅行", "夏天"],
			takenAt: "2025-07",
			accent: "mint",
			pinned: true,
			visible: true,
			sortOrder: 6,
			updatedBy: "owner-1",
		});
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
		expect(result).toMatchObject({
			id: "set-1",
			title: "海边的一天",
			tags: ["旅行", "夏天"],
			accent: "mint",
		});
	});
});

describe("addPhotoSetItemForActor", () => {
	test("rejects non-primary owners and invalid set ids", async () => {
		await expect(
			addPhotoSetItemForActor("set-1", {}, standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(
			addPhotoSetItemForActor("   ", { dataUrl: "x" }, primaryOwner),
		).rejects.toThrow("照片集 ID 无效");
	});

	test("rejects missing sets and sets that already have nine photos", async () => {
		prisma.photoSet.findUnique.mockResolvedValue(null as never);
		await expect(
			addPhotoSetItemForActor("set-1", { dataUrl: "x" }, primaryOwner),
		).rejects.toThrow("照片集不存在");

		prisma.photoSet.findUnique.mockResolvedValue(photoSetRow() as never);
		prisma.photoWallItem.count.mockResolvedValue(9 as never);
		await expect(
			addPhotoSetItemForActor(
				"set-1",
				{ dataUrl: await makePngDataUrl() },
				primaryOwner,
			),
		).rejects.toThrow("照片集最多 9 张照片");
		expect(uploadToImageKitMock).not.toHaveBeenCalled();
	});

	test("adds a photo with an explicit sortOrder and skips photo metadata validation", async () => {
		prisma.photoSet.findUnique.mockResolvedValue(photoSetRow() as never);
		prisma.photoWallItem.count.mockResolvedValue(2 as never);
		prisma.photoWallItem.create.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) =>
				photoRow({ ...data, tags: [] }),
		);

		const result = await addPhotoSetItemForActor(
			"set-1",
			{
				dataUrl: await makePngDataUrl(),
				fileName: "sea.png",
				sortOrder: 3,
				title: "ignored",
				takenAt: "invalid",
			},
			primaryOwner,
		);

		const createInput = prisma.photoWallItem.create.mock.calls[0]?.[0] as {
			data: Record<string, unknown>;
		};
		expect(createInput.data).toMatchObject({
			setId: "set-1",
			sortOrder: 3,
			title: "",
			takenAt: "",
			tags: [],
		});
		expect(prisma.photoWallItem.aggregate).not.toHaveBeenCalled();
		expect(result.setId).toBe("set-1");
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
	});

	test("computes the next sortOrder within the set when none is provided", async () => {
		prisma.photoSet.findUnique.mockResolvedValue(photoSetRow() as never);
		prisma.photoWallItem.count.mockResolvedValue(1 as never);
		prisma.photoWallItem.aggregate.mockResolvedValue({
			_max: { sortOrder: 2 },
		} as never);
		prisma.photoWallItem.create.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) =>
				photoRow({ ...data, tags: [] }),
		);

		await addPhotoSetItemForActor(
			"set-1",
			{ dataUrl: await makePngDataUrl() },
			primaryOwner,
		);

		expect(prisma.photoWallItem.aggregate).toHaveBeenCalledWith({
			where: { setId: "set-1" },
			_max: { sortOrder: true },
		});
		const createInput = prisma.photoWallItem.create.mock.calls[0]?.[0] as {
			data: Record<string, unknown>;
		};
		expect(createInput.data.sortOrder).toBe(3);
	});
});

describe("updatePhotoSetForActor", () => {
	test("rejects non-primary owners and invalid input", async () => {
		await expect(
			updatePhotoSetForActor("set-1", { title: "x" }, standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(
			updatePhotoSetForActor("  ", { title: "x" }, primaryOwner),
		).rejects.toThrow("照片集 ID 无效");
		await expect(
			updatePhotoSetForActor("set-1", { takenAt: "bad" }, primaryOwner),
		).rejects.toThrow("拍摄日期格式必须为");
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("throws when the set does not exist", async () => {
		prisma.photoSet.findUnique.mockResolvedValue(null as never);

		await expect(
			updatePhotoSetForActor("set-1", { title: "x" }, primaryOwner),
		).rejects.toThrow("照片集不存在");
		expect(prisma.photoSet.update).not.toHaveBeenCalled();
	});

	test("updates shared metadata and clears the cache", async () => {
		prisma.photoSet.findUnique.mockResolvedValue(photoSetRow() as never);
		prisma.photoSet.update.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) =>
				photoSetRow({ ...data, visible: false }),
		);

		const result = await updatePhotoSetForActor(
			"set-1",
			{
				title: "海风",
				caption: "第一次看海",
				takenAt: " 2025-07 ",
				accent: "butter",
				pinned: true,
				visible: false,
			},
			primaryOwner,
		);

		const updateInput = prisma.photoSet.update.mock.calls[0]?.[0] as {
			where: { id: string };
			data: Record<string, unknown>;
		};
		expect(updateInput.where).toEqual({ id: "set-1" });
		expect(updateInput.data).toMatchObject({
			title: "海风",
			caption: "第一次看海",
			takenAt: "2025-07",
			accent: "butter",
			pinned: true,
			visible: false,
			updatedBy: "owner-1",
		});
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
		expect(result).toMatchObject({ title: "海风", visible: false });
	});
});

describe("deletePhotoSetForActor", () => {
	test("rejects non-primary owners", async () => {
		await expect(
			deletePhotoSetForActor("set-1", promotedOwner),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("returns false for invalid ids or missing sets", async () => {
		await expect(deletePhotoSetForActor("  ", primaryOwner)).resolves.toBe(
			false,
		);
		prisma.photoSet.findUnique.mockResolvedValue(null as never);
		await expect(deletePhotoSetForActor("missing", primaryOwner)).resolves.toBe(
			false,
		);
		expect(prisma.$transaction).not.toHaveBeenCalled();
	});

	test("deletes items and set in a transaction, clears cache and removes files", async () => {
		prisma.photoSet.findUnique.mockResolvedValue(
			photoSetRow({
				items: [{ fileId: "file-1" }, { fileId: null }, { fileId: "file-2" }],
			}) as never,
		);

		await expect(deletePhotoSetForActor("set-1", primaryOwner)).resolves.toBe(
			true,
		);

		expect(prisma.$transaction).toHaveBeenCalledTimes(1);
		expect(prisma.photoWallItem.deleteMany).toHaveBeenCalledWith({
			where: { setId: "set-1" },
		});
		expect(prisma.photoSet.deleteMany).toHaveBeenCalledWith({
			where: { id: "set-1" },
		});
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
		expect(deleteImageKitFilesMock).toHaveBeenCalledWith(["file-1", "file-2"]);
	});

	test("skips ImageKit cleanup when no file ids exist", async () => {
		prisma.photoSet.findUnique.mockResolvedValue(
			photoSetRow({ items: [{ fileId: null }] }) as never,
		);

		await expect(deletePhotoSetForActor("set-1", primaryOwner)).resolves.toBe(
			true,
		);
		expect(deleteImageKitFilesMock).not.toHaveBeenCalled();
	});

	test("warns but still returns true when ImageKit cleanup fails", async () => {
		const warnSpy = rstest.spyOn(console, "warn").mockImplementation(() => {});
		prisma.photoSet.findUnique.mockResolvedValue(
			photoSetRow({ items: [{ fileId: "file-1" }] }) as never,
		);
		deleteImageKitFilesMock.mockRejectedValue(
			new Error("imagekit down") as never,
		);

		await expect(deletePhotoSetForActor("set-1", primaryOwner)).resolves.toBe(
			true,
		);
		expect(warnSpy).toHaveBeenCalled();
		warnSpy.mockRestore();
	});
});

describe("reorderPhotoSetItemsForActor", () => {
	test("rejects non-primary owners", async () => {
		await expect(
			reorderPhotoSetItemsForActor("set-1", ["photo-1"], standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("returns false for unusable ids or too many photos", async () => {
		await expect(
			reorderPhotoSetItemsForActor("  ", ["p"], primaryOwner),
		).resolves.toBe(false);
		await expect(
			reorderPhotoSetItemsForActor("set-1", [], primaryOwner),
		).resolves.toBe(false);
		await expect(
			reorderPhotoSetItemsForActor(
				"set-1",
				Array.from({ length: 10 }, (_, index) => `p-${index}`),
				primaryOwner,
			),
		).resolves.toBe(false);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("returns false when the set is missing", async () => {
		prisma.photoSet.findUnique.mockResolvedValue(null as never);

		await expect(
			reorderPhotoSetItemsForActor("set-1", ["photo-1"], primaryOwner),
		).resolves.toBe(false);
		expect(prisma.$transaction).not.toHaveBeenCalled();
	});

	test("deduplicates and updates sortOrder within the set in one transaction", async () => {
		prisma.photoSet.findUnique.mockResolvedValue(photoSetRow() as never);

		await expect(
			reorderPhotoSetItemsForActor(
				"set-1",
				["photo-2", "photo-1", "photo-2"],
				primaryOwner,
			),
		).resolves.toBe(true);

		expect(prisma.$transaction).toHaveBeenCalledTimes(1);
		expect(prisma.photoWallItem.updateMany).toHaveBeenNthCalledWith(1, {
			where: { id: "photo-2", setId: "set-1" },
			data: { sortOrder: 0 },
		});
		expect(prisma.photoWallItem.updateMany).toHaveBeenNthCalledWith(2, {
			where: { id: "photo-1", setId: "set-1" },
			data: { sortOrder: 1 },
		});
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
	});
});

describe("reorderPhotoWallEntriesForActor", () => {
	test("rejects non-primary owners", async () => {
		await expect(
			reorderPhotoWallEntriesForActor(
				[{ kind: "photo", id: "photo-1" }],
				standardViewer,
			),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("returns false for empty or invalid entries", async () => {
		await expect(
			reorderPhotoWallEntriesForActor([], primaryOwner),
		).resolves.toBe(false);
		await expect(
			reorderPhotoWallEntriesForActor(
				Array.from({ length: 501 }, (_, index) => ({
					kind: "photo" as const,
					id: `photo-${index}`,
				})),
				primaryOwner,
			),
		).resolves.toBe(false);
		await expect(
			reorderPhotoWallEntriesForActor(
				[{ kind: "photo", id: "" }],
				primaryOwner,
			),
		).resolves.toBe(false);
		await expect(
			reorderPhotoWallEntriesForActor(
				[{ kind: "other" as never, id: "x" }],
				primaryOwner,
			),
		).resolves.toBe(false);
		await expect(
			reorderPhotoWallEntriesForActor([null as never], primaryOwner),
		).resolves.toBe(false);
		expect(getPrismaMock).not.toHaveBeenCalled();
	});

	test("updates sets and photos in one transaction and clears the cache", async () => {
		await expect(
			reorderPhotoWallEntriesForActor(
				[
					{ kind: "set", id: "set-1" },
					{ kind: "photo", id: "photo-1" },
					{ kind: "set", id: "set-1" },
				],
				primaryOwner,
			),
		).resolves.toBe(true);

		expect(prisma.$transaction).toHaveBeenCalledTimes(1);
		expect(prisma.photoSet.update).toHaveBeenCalledWith({
			where: { id: "set-1" },
			data: { sortOrder: 0 },
		});
		expect(prisma.photoWallItem.update).toHaveBeenCalledWith({
			where: { id: "photo-1" },
			data: { sortOrder: 1 },
		});
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v2");
	});
});
