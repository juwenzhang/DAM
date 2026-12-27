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
	createPhotoForActor,
	deletePhotoForActor,
	getAdminPhotoWall,
	getPublicPhotoWall,
	reorderPhotosForActor,
	updatePhotoForActor,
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
			deleteMany: rstest.fn(),
			aggregate: rstest.fn(),
		},
		$transaction: rstest.fn(),
	};
	prisma.$transaction.mockImplementation((operations: unknown[]) =>
		Promise.all(operations),
	);
	prisma.photoWallItem.update.mockResolvedValue({});
	return prisma;
}

function photoRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "photo-1",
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
	test("returns cached items without querying PostgreSQL", async () => {
		const cached = [photoRow()];
		cacheGetJsonMock.mockResolvedValue(cached as never);

		const result = await getPublicPhotoWall();

		expect(result).toBe(cached);
		expect(getPrismaMock).not.toHaveBeenCalled();
		expect(prisma.photoWallItem.findMany).not.toHaveBeenCalled();
	});

	test("maps rows, filters tags and writes the cache on miss", async () => {
		prisma.photoWallItem.findMany.mockResolvedValue([
			photoRow({ width: 800, height: 1200, layout: "auto" }),
		] as never);

		const result = await getPublicPhotoWall();

		expect(prisma.photoWallItem.findMany).toHaveBeenCalledWith({
			where: { visible: true },
			orderBy: [
				{ pinned: "desc" },
				{ sortOrder: "asc" },
				{ takenAt: "desc" },
				{ createdAt: "desc" },
			],
		});
		expect(result).toHaveLength(1);
		expect(result[0]).toMatchObject({
			id: "photo-1",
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
			"site:photo-wall:v1",
			result,
			300,
		);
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

	test("returns all rows including hidden ones for the primary owner", async () => {
		prisma.photoWallItem.findMany.mockResolvedValue([
			photoRow({ visible: false }),
		] as never);

		const result = await getAdminPhotoWall(primaryOwner);

		expect(prisma.photoWallItem.findMany).toHaveBeenCalledWith({
			orderBy: [
				{ pinned: "desc" },
				{ sortOrder: "asc" },
				{ takenAt: "desc" },
				{ createdAt: "desc" },
			],
		});
		expect(result[0]?.visible).toBe(false);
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
			customMetadata: Record<string, unknown>;
		};
		expect(uploadInput.file).toBeInstanceOf(Buffer);
		expect(uploadInput.folder).toMatch(/^\/dam-photos\/[0-9a-f-]{36}$/);
		expect(uploadInput.fileName).toMatch(/^[0-9a-f]{12}\.webp$/);
		expect(uploadInput.tags).toEqual(["photo-wall", "旅行", "夜景"]);
		expect(uploadInput.customMetadata).toMatchObject({
			category: "photo-wall",
			title: "晚霞",
		});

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
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v1");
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
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v1");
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
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v1");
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
		expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:photo-wall:v1");
	});
});
