import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import type {
	Prisma,
	PhotoWallItem as PrismaPhotoWallItem,
} from "#/generated/prisma/client";
import {
	type Actor,
	assertPrimaryOwnerActor,
} from "#/modules/auth/contracts/actor";
import {
	imagekitUrl,
	photoWallFolder,
	photoWallPath,
} from "#/modules/media/domain/imagekit-paths";
import {
	deleteImageKitFiles,
	isImageKitConfigured,
	uploadToImageKit,
} from "#/modules/media/infrastructure/imagekit.server";
import {
	isValidPhotoTakenAt,
	normalizePhotoAccent,
	normalizePhotoLayout,
	normalizePhotoTags,
	normalizePhotoTakenAt,
	PHOTO_ACCENTS,
	PHOTO_LAYOUTS,
	type PhotoWallItemView,
	resolvePhotoSpan,
} from "#/modules/photos/domain/photo";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "#/server/cache/redis.server";
import { getPrisma } from "#/server/db/prisma.server";

const PHOTO_WALL_CACHE_KEY = "site:photo-wall:v1";
const PHOTO_WALL_CACHE_TTL_SECONDS = 300;
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MAX_PHOTO_DATA_URL_LENGTH = 12 * 1024 * 1024;
const PHOTO_MAX_EDGE = 2200;

const photoMetadataSchema = z.object({
	title: z.string().trim().max(120).optional().default(""),
	titleEn: z.string().trim().max(120).optional().default(""),
	caption: z.string().trim().max(500).optional().default(""),
	captionEn: z.string().trim().max(500).optional().default(""),
	alt: z.string().trim().max(200).optional().default(""),
	altEn: z.string().trim().max(200).optional().default(""),
	takenAt: z
		.string()
		.trim()
		.max(10)
		.refine(
			(value) => isValidPhotoTakenAt(value),
			"拍摄日期格式必须为 YYYY / YYYY-MM / YYYY-MM-DD 或留空",
		)
		.optional()
		.default(""),
	location: z.string().trim().max(120).optional().default(""),
	locationEn: z.string().trim().max(120).optional().default(""),
	tags: z
		.unknown()
		.optional()
		.transform((value) => normalizePhotoTags(value)),
	layout: z
		.enum(PHOTO_LAYOUTS)
		.optional()
		.default("auto")
		.transform((value) => normalizePhotoLayout(value)),
	accent: z
		.enum(PHOTO_ACCENTS)
		.optional()
		.default("sakura")
		.transform((value) => normalizePhotoAccent(value)),
	pinned: z.boolean().optional().default(false),
	visible: z.boolean().optional().default(true),
});

type PhotoMetadataInput = z.infer<typeof photoMetadataSchema>;

function parsePhotoMetadata(data: unknown): PhotoMetadataInput {
	if (!data || typeof data !== "object" || Array.isArray(data)) {
		throw new Error("照片参数无效");
	}
	const parsed = photoMetadataSchema.safeParse(data);
	if (!parsed.success) {
		throw new Error(
			parsed.error.issues
				.map((issue) => issue.message)
				.filter(Boolean)
				.join("；") || "照片元数据校验失败",
		);
	}
	return {
		...parsed.data,
		takenAt: normalizePhotoTakenAt(parsed.data.takenAt),
	};
}

function asStringArray(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function mapPhotoRow(row: PrismaPhotoWallItem): PhotoWallItemView {
	const layout = normalizePhotoLayout(row.layout);
	const accent = normalizePhotoAccent(row.accent);
	return {
		id: row.id,
		imagePath: row.imagePath,
		width: row.width,
		height: row.height,
		thumbUrl: imagekitUrl(row.imagePath, "w-700,q-82"),
		largeUrl: imagekitUrl(row.imagePath, "w-1800,q-86"),
		title: row.title,
		titleEn: row.titleEn,
		caption: row.caption,
		captionEn: row.captionEn,
		alt: row.alt,
		altEn: row.altEn,
		takenAt: row.takenAt,
		location: row.location,
		locationEn: row.locationEn,
		tags: asStringArray(row.tags),
		layout,
		accent,
		span: resolvePhotoSpan(row.width, row.height, layout),
		pinned: row.pinned,
		visible: row.visible,
		sortOrder: row.sortOrder,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

async function invalidatePhotoWallCache(): Promise<void> {
	await deleteCacheKey(PHOTO_WALL_CACHE_KEY);
}

function decodePhotoDataUrl(value: unknown): {
	buffer: Buffer;
	mimeType: string;
} {
	if (typeof value !== "string" || !value.trim()) {
		throw new Error("请选择要上传的照片");
	}
	if (value.length > MAX_PHOTO_DATA_URL_LENGTH) {
		throw new Error("照片太大，请上传 8MB 以内的图片");
	}
	const match =
		/^data:image\/(?:webp|png|jpe?g);base64,([A-Za-z0-9+/=]+)$/i.exec(
			value.trim(),
		);
	if (!match) {
		throw new Error("仅支持 WebP / PNG / JPEG 图片");
	}
	const buffer = Buffer.from(match[1], "base64");
	if (buffer.length === 0) throw new Error("照片内容为空");
	if (buffer.length > MAX_PHOTO_BYTES) {
		throw new Error("照片太大，请上传 8MB 以内的图片");
	}
	return { buffer, mimeType: "image/webp" };
}

async function processPhotoBuffer(raw: Buffer): Promise<{
	buffer: Buffer;
	width: number;
	height: number;
}> {
	let processed: Buffer;
	try {
		processed = await sharp(raw)
			.rotate()
			.resize({
				width: PHOTO_MAX_EDGE,
				height: PHOTO_MAX_EDGE,
				fit: "inside",
				withoutEnlargement: true,
			})
			.webp({ quality: 84 })
			.toBuffer();
	} catch (error) {
		throw new Error(
			`无法解析照片：${error instanceof Error ? error.message : "未知错误"}`,
		);
	}
	const metadata = await sharp(processed).metadata();
	return {
		buffer: processed,
		width: metadata.width ?? 0,
		height: metadata.height ?? 0,
	};
}

/** 读取公开照片墙：Redis → PostgreSQL → 空列表兜底 */
export async function getPublicPhotoWall(): Promise<PhotoWallItemView[]> {
	try {
		const cached =
			await cacheGetJson<PhotoWallItemView[]>(PHOTO_WALL_CACHE_KEY);
		if (Array.isArray(cached)) return cached;
	} catch {
		// ignore cache errors
	}
	try {
		const prisma = getPrisma();
		const rows = await prisma.photoWallItem.findMany({
			where: { visible: true },
			orderBy: [
				{ pinned: "desc" },
				{ sortOrder: "asc" },
				{ takenAt: "desc" },
				{ createdAt: "desc" },
			],
		});
		const items = rows.map(mapPhotoRow);
		await cacheSetJson(
			PHOTO_WALL_CACHE_KEY,
			items,
			PHOTO_WALL_CACHE_TTL_SECONDS,
		);
		return items;
	} catch (error) {
		console.warn(
			"[photos] 读取照片墙失败，回退空列表：",
			error instanceof Error ? error.message : error,
		);
		return [];
	}
}

/** 管理端读取所有照片（含隐藏项） */
export async function getAdminPhotoWall(
	actor: Actor,
): Promise<PhotoWallItemView[]> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可管理照片墙");
	const prisma = getPrisma();
	const rows = await prisma.photoWallItem.findMany({
		orderBy: [
			{ pinned: "desc" },
			{ sortOrder: "asc" },
			{ takenAt: "desc" },
			{ createdAt: "desc" },
		],
	});
	return rows.map(mapPhotoRow);
}

/** 创建照片：鉴权 → 校验元数据 → 处理图片 → 上传 ImageKit → 写入独立 metadata 表 */
export async function createPhotoForActor(
	data: unknown,
	actor: Actor,
): Promise<PhotoWallItemView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可发布照片");
	if (!data || typeof data !== "object" || Array.isArray(data)) {
		throw new Error("照片参数无效");
	}
	const payload = data as { dataUrl?: unknown; fileName?: unknown };
	const meta = parsePhotoMetadata(data);
	const fileName =
		typeof payload.fileName === "string" ? payload.fileName.trim() : "";
	const decoded = decodePhotoDataUrl(payload.dataUrl);
	if (!isImageKitConfigured()) {
		throw new Error(
			"ImageKit 未配置：请设置 IMAGEKIT_PRIVATE_KEY 与 IMAGEKIT_URL_ENDPOINT",
		);
	}
	const processed = await processPhotoBuffer(decoded.buffer);
	const id = randomUUID();
	const version = createHash("sha256")
		.update(processed.buffer)
		.digest("hex")
		.slice(0, 12);
	const folder = photoWallFolder(id);
	const uploaded = await uploadToImageKit({
		file: processed.buffer,
		fileName: `${version}.webp`,
		folder,
		tags: ["photo-wall", ...meta.tags],
		customMetadata: {
			category: "photo-wall",
			title: meta.title || meta.titleEn || "photo",
			photoId: id,
		},
	});
	const imagePath = uploaded.filePath || photoWallPath(id, version);
	const prisma = getPrisma();
	let row: PrismaPhotoWallItem;
	try {
		const max = await prisma.photoWallItem.aggregate({
			_max: { sortOrder: true },
		});
		row = await prisma.photoWallItem.create({
			data: {
				id,
				fileId: uploaded.fileId ?? null,
				imagePath,
				width: processed.width,
				height: processed.height,
				title: meta.title,
				titleEn: meta.titleEn,
				caption: meta.caption,
				captionEn: meta.captionEn,
				alt: meta.alt,
				altEn: meta.altEn,
				takenAt: meta.takenAt,
				location: meta.location,
				locationEn: meta.locationEn,
				tags: meta.tags as Prisma.InputJsonValue,
				layout: meta.layout,
				accent: meta.accent,
				pinned: meta.pinned,
				visible: meta.visible,
				sortOrder: (max._max.sortOrder ?? -1) + 1,
				metadata: {
					originalFilename: fileName || null,
					mimeType: decoded.mimeType,
				} as Prisma.InputJsonValue,
				updatedBy: actor.userId ?? actor.login ?? null,
			},
		});
	} catch (error) {
		if (uploaded.fileId) {
			try {
				await deleteImageKitFiles([uploaded.fileId]);
			} catch {
				// 回滚失败不影响原始错误
			}
		}
		throw error;
	}
	await invalidatePhotoWallCache();
	return mapPhotoRow(row);
}

export async function updatePhotoForActor(
	id: string,
	data: unknown,
	actor: Actor,
): Promise<PhotoWallItemView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可编辑照片");
	if (typeof id !== "string" || !id.trim()) throw new Error("照片 ID 无效");
	const meta = parsePhotoMetadata(data);
	const prisma = getPrisma();
	const existing = await prisma.photoWallItem.findUnique({ where: { id } });
	if (!existing) throw new Error("照片不存在");
	const row = await prisma.photoWallItem.update({
		where: { id },
		data: {
			title: meta.title,
			titleEn: meta.titleEn,
			caption: meta.caption,
			captionEn: meta.captionEn,
			alt: meta.alt,
			altEn: meta.altEn,
			takenAt: meta.takenAt,
			location: meta.location,
			locationEn: meta.locationEn,
			tags: meta.tags as Prisma.InputJsonValue,
			layout: meta.layout,
			accent: meta.accent,
			pinned: meta.pinned,
			visible: meta.visible,
			updatedBy: actor.userId ?? actor.login ?? null,
		},
	});
	await invalidatePhotoWallCache();
	return mapPhotoRow(row);
}

export async function deletePhotoForActor(
	id: string,
	actor: Actor,
): Promise<boolean> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可删除照片");
	if (typeof id !== "string" || !id.trim()) return false;
	const prisma = getPrisma();
	const existing = await prisma.photoWallItem.findUnique({ where: { id } });
	if (!existing) return false;
	await prisma.photoWallItem.deleteMany({ where: { id } });
	await invalidatePhotoWallCache();
	if (existing.fileId) {
		try {
			await deleteImageKitFiles([existing.fileId]);
		} catch (error) {
			console.warn(
				"[photos] 清理 ImageKit 文件失败：",
				error instanceof Error ? error.message : error,
			);
		}
	}
	return true;
}

export async function reorderPhotosForActor(
	ids: string[],
	actor: Actor,
): Promise<boolean> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可调整照片顺序");
	if (!Array.isArray(ids) || ids.length === 0) return false;
	const uniqueIds = Array.from(
		new Set(ids.filter((id) => typeof id === "string" && id)),
	);
	if (uniqueIds.length === 0 || uniqueIds.length > 500) return false;
	const prisma = getPrisma();
	await prisma.$transaction(
		uniqueIds.map((id, index) =>
			prisma.photoWallItem.update({
				where: { id },
				data: { sortOrder: index },
			}),
		),
	);
	await invalidatePhotoWallCache();
	return true;
}
