import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import type {
	Prisma,
	PhotoSet as PrismaPhotoSet,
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
	PHOTO_SET_MAX_ITEMS,
	type PhotoSetView,
	type PhotoWallEntryView,
	type PhotoWallItemView,
	resolvePhotoSpan,
} from "#/modules/photos/domain/photo";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "#/server/cache/redis.server";
import { getPrisma } from "#/server/db/prisma.server";

const PHOTO_WALL_CACHE_KEY = "site:photo-wall:v2";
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

const photoSetMetadataSchema = z.object({
	title: z.string().trim().max(120).optional().default(""),
	titleEn: z.string().trim().max(120).optional().default(""),
	caption: z.string().trim().max(1000).optional().default(""),
	captionEn: z.string().trim().max(1000).optional().default(""),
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
	accent: z
		.enum(PHOTO_ACCENTS)
		.optional()
		.default("sakura")
		.transform((value) => normalizePhotoAccent(value)),
	pinned: z.boolean().optional().default(false),
	visible: z.boolean().optional().default(true),
});

type PhotoMetadataInput = z.infer<typeof photoMetadataSchema>;
type PhotoSetMetadataInput = z.infer<typeof photoSetMetadataSchema>;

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

function parsePhotoSetMetadata(data: unknown): PhotoSetMetadataInput {
	if (!data || typeof data !== "object" || Array.isArray(data)) {
		throw new Error("照片集参数无效");
	}
	const parsed = photoSetMetadataSchema.safeParse(data);
	if (!parsed.success) {
		throw new Error(
			parsed.error.issues
				.map((issue) => issue.message)
				.filter(Boolean)
				.join("；") || "照片集元数据校验失败",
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
		setId: row.setId ?? null,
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

function mapPhotoSetRow(row: PrismaPhotoSet): PhotoSetView {
	return {
		id: row.id,
		title: row.title,
		titleEn: row.titleEn,
		caption: row.caption,
		captionEn: row.captionEn,
		takenAt: row.takenAt,
		location: row.location,
		locationEn: row.locationEn,
		tags: asStringArray(row.tags),
		accent: normalizePhotoAccent(row.accent),
		pinned: row.pinned,
		visible: row.visible,
		sortOrder: row.sortOrder,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

interface SortableEntry {
	pinned: boolean;
	sortOrder: number;
	takenAt: string;
	createdAt: Date;
	view: PhotoWallEntryView;
}

function buildEntries(
	sets: PrismaPhotoSet[],
	items: PrismaPhotoWallItem[],
): PhotoWallEntryView[] {
	const setMap = new Map(sets.map((set) => [set.id, set]));
	const grouped = new Map<string, PrismaPhotoWallItem[]>();
	const standalone: PrismaPhotoWallItem[] = [];
	for (const item of items) {
		if (!item.setId) {
			standalone.push(item);
			continue;
		}
		if (!setMap.has(item.setId)) continue;
		const list = grouped.get(item.setId) ?? [];
		list.push(item);
		grouped.set(item.setId, list);
	}

	const sortable: SortableEntry[] = [];
	for (const row of standalone) {
		sortable.push({
			pinned: row.pinned,
			sortOrder: row.sortOrder,
			takenAt: row.takenAt,
			createdAt: row.createdAt,
			view: { kind: "photo", item: mapPhotoRow(row) },
		});
	}
	for (const set of sets) {
		const setItems = (grouped.get(set.id) ?? [])
			.slice()
			.sort((a, b) => {
				if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
				return a.createdAt.getTime() - b.createdAt.getTime();
			})
			.map(mapPhotoRow);
		if (setItems.length === 0) continue;
		sortable.push({
			pinned: set.pinned,
			sortOrder: set.sortOrder,
			takenAt: set.takenAt,
			createdAt: set.createdAt,
			view: { kind: "set", set: mapPhotoSetRow(set), items: setItems },
		});
	}

	sortable.sort((a, b) => {
		if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
		if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
		if (a.takenAt !== b.takenAt) return a.takenAt < b.takenAt ? 1 : -1;
		return b.createdAt.getTime() - a.createdAt.getTime();
	});
	return sortable.map((entry) => entry.view);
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
export async function getPublicPhotoWall(): Promise<PhotoWallEntryView[]> {
	try {
		const cached =
			await cacheGetJson<PhotoWallEntryView[]>(PHOTO_WALL_CACHE_KEY);
		if (Array.isArray(cached)) return cached;
	} catch {
		// ignore cache errors
	}
	try {
		const prisma = getPrisma();
		const [sets, items] = await Promise.all([
			prisma.photoSet.findMany({
				where: { visible: true },
				orderBy: [
					{ pinned: "desc" },
					{ sortOrder: "asc" },
					{ takenAt: "desc" },
					{ createdAt: "desc" },
				],
			}),
			prisma.photoWallItem.findMany({
				where: { visible: true },
				orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
			}),
		]);
		const entries = buildEntries(sets, items);
		await cacheSetJson(
			PHOTO_WALL_CACHE_KEY,
			entries,
			PHOTO_WALL_CACHE_TTL_SECONDS,
		);
		return entries;
	} catch (error) {
		console.warn(
			"[photos] 读取照片墙失败，回退空列表：",
			error instanceof Error ? error.message : error,
		);
		return [];
	}
}

/** 管理端读取所有照片与照片集（含隐藏项） */
export async function getAdminPhotoWall(
	actor: Actor,
): Promise<PhotoWallEntryView[]> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可管理照片墙");
	const prisma = getPrisma();
	const [sets, items] = await Promise.all([
		prisma.photoSet.findMany({
			orderBy: [
				{ pinned: "desc" },
				{ sortOrder: "asc" },
				{ takenAt: "desc" },
				{ createdAt: "desc" },
			],
		}),
		prisma.photoWallItem.findMany({
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		}),
	]);
	return buildEntries(sets, items);
}

async function nextSortOrder(
	prisma: ReturnType<typeof getPrisma>,
): Promise<number> {
	const [itemMax, setMax] = await Promise.all([
		prisma.photoWallItem.aggregate({ _max: { sortOrder: true } }),
		prisma.photoSet.aggregate({ _max: { sortOrder: true } }),
	]);
	return (
		Math.max(itemMax._max.sortOrder ?? -1, setMax._max.sortOrder ?? -1) + 1
	);
}

async function persistPhoto(
	data: unknown,
	actor: Actor,
	options: { setId?: string; sortOrder?: number } = {},
): Promise<PhotoWallItemView> {
	if (!data || typeof data !== "object" || Array.isArray(data)) {
		throw new Error("照片参数无效");
	}
	const payload = data as { dataUrl?: unknown; fileName?: unknown };
	const meta = options.setId ? null : parsePhotoMetadata(data);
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
		tags: ["photo-wall"],
	});
	const imagePath = uploaded.filePath || photoWallPath(id, version);
	const prisma = getPrisma();
	let row: PrismaPhotoWallItem;
	try {
		let sortOrder = options.sortOrder;
		if (typeof sortOrder !== "number" || !Number.isFinite(sortOrder)) {
			if (options.setId) {
				const max = await prisma.photoWallItem.aggregate({
					where: { setId: options.setId },
					_max: { sortOrder: true },
				});
				sortOrder = (max._max.sortOrder ?? -1) + 1;
			} else {
				sortOrder = await nextSortOrder(prisma);
			}
		}
		row = await prisma.photoWallItem.create({
			data: {
				id,
				setId: options.setId ?? null,
				fileId: uploaded.fileId ?? null,
				imagePath,
				width: processed.width,
				height: processed.height,
				title: meta?.title ?? "",
				titleEn: meta?.titleEn ?? "",
				caption: meta?.caption ?? "",
				captionEn: meta?.captionEn ?? "",
				alt: meta?.alt ?? "",
				altEn: meta?.altEn ?? "",
				takenAt: meta?.takenAt ?? "",
				location: meta?.location ?? "",
				locationEn: meta?.locationEn ?? "",
				tags: (meta?.tags ?? []) as Prisma.InputJsonValue,
				layout: meta?.layout ?? "auto",
				accent: meta?.accent ?? "sakura",
				pinned: meta?.pinned ?? false,
				visible: meta?.visible ?? true,
				sortOrder,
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

/** 创建单张照片：鉴权 → 校验元数据 → 处理图片 → 上传 ImageKit → 写入独立 metadata 表 */
export async function createPhotoForActor(
	data: unknown,
	actor: Actor,
): Promise<PhotoWallItemView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可发布照片");
	return persistPhoto(data, actor);
}

/** 创建照片集：仅创建共享元数据，照片随后逐张添加 */
export async function createPhotoSetForActor(
	data: unknown,
	actor: Actor,
): Promise<PhotoSetView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可发布照片集");
	const meta = parsePhotoSetMetadata(data);
	const prisma = getPrisma();
	const sortOrder = await nextSortOrder(prisma);
	const row = await prisma.photoSet.create({
		data: {
			title: meta.title,
			titleEn: meta.titleEn,
			caption: meta.caption,
			captionEn: meta.captionEn,
			takenAt: meta.takenAt,
			location: meta.location,
			locationEn: meta.locationEn,
			tags: meta.tags as Prisma.InputJsonValue,
			accent: meta.accent,
			pinned: meta.pinned,
			visible: meta.visible,
			sortOrder,
			updatedBy: actor.userId ?? actor.login ?? null,
		},
	});
	await invalidatePhotoWallCache();
	return mapPhotoSetRow(row);
}

/** 向照片集添加一张照片（客户端逐张上传以避开请求体大小限制） */
export async function addPhotoSetItemForActor(
	setId: string,
	data: unknown,
	actor: Actor,
): Promise<PhotoWallItemView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可发布照片集");
	if (typeof setId !== "string" || !setId.trim()) {
		throw new Error("照片集 ID 无效");
	}
	const prisma = getPrisma();
	const set = await prisma.photoSet.findUnique({ where: { id: setId } });
	if (!set) throw new Error("照片集不存在");
	const count = await prisma.photoWallItem.count({ where: { setId } });
	if (count >= PHOTO_SET_MAX_ITEMS) {
		throw new Error(`照片集最多 ${PHOTO_SET_MAX_ITEMS} 张照片`);
	}
	const sortOrderRaw =
		data && typeof data === "object" && "sortOrder" in data
			? (data as { sortOrder?: unknown }).sortOrder
			: undefined;
	const sortOrder =
		typeof sortOrderRaw === "number" && Number.isFinite(sortOrderRaw)
			? sortOrderRaw
			: undefined;
	return persistPhoto(data, actor, { setId, sortOrder });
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

export async function updatePhotoSetForActor(
	id: string,
	data: unknown,
	actor: Actor,
): Promise<PhotoSetView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可编辑照片集");
	if (typeof id !== "string" || !id.trim()) throw new Error("照片集 ID 无效");
	const meta = parsePhotoSetMetadata(data);
	const prisma = getPrisma();
	const existing = await prisma.photoSet.findUnique({ where: { id } });
	if (!existing) throw new Error("照片集不存在");
	const row = await prisma.photoSet.update({
		where: { id },
		data: {
			title: meta.title,
			titleEn: meta.titleEn,
			caption: meta.caption,
			captionEn: meta.captionEn,
			takenAt: meta.takenAt,
			location: meta.location,
			locationEn: meta.locationEn,
			tags: meta.tags as Prisma.InputJsonValue,
			accent: meta.accent,
			pinned: meta.pinned,
			visible: meta.visible,
			updatedBy: actor.userId ?? actor.login ?? null,
		},
	});
	await invalidatePhotoWallCache();
	return mapPhotoSetRow(row);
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

export async function deletePhotoSetForActor(
	id: string,
	actor: Actor,
): Promise<boolean> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可删除照片集");
	if (typeof id !== "string" || !id.trim()) return false;
	const prisma = getPrisma();
	const existing = await prisma.photoSet.findUnique({
		where: { id },
		include: { items: { select: { fileId: true } } },
	});
	if (!existing) return false;
	await prisma.$transaction([
		prisma.photoWallItem.deleteMany({ where: { setId: id } }),
		prisma.photoSet.deleteMany({ where: { id } }),
	]);
	await invalidatePhotoWallCache();
	const fileIds = existing.items
		.map((item) => item.fileId)
		.filter((fileId): fileId is string => Boolean(fileId));
	if (fileIds.length > 0) {
		try {
			await deleteImageKitFiles(fileIds);
		} catch (error) {
			console.warn(
				"[photos] 清理照片集 ImageKit 文件失败：",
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

export async function reorderPhotoSetItemsForActor(
	setId: string,
	ids: string[],
	actor: Actor,
): Promise<boolean> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可调整照片集顺序");
	if (typeof setId !== "string" || !setId.trim()) return false;
	if (!Array.isArray(ids) || ids.length === 0) return false;
	const uniqueIds = Array.from(
		new Set(ids.filter((id) => typeof id === "string" && id)),
	);
	if (uniqueIds.length === 0 || uniqueIds.length > PHOTO_SET_MAX_ITEMS) {
		return false;
	}
	const prisma = getPrisma();
	const set = await prisma.photoSet.findUnique({ where: { id: setId } });
	if (!set) return false;
	await prisma.$transaction(
		uniqueIds.map((id, index) =>
			prisma.photoWallItem.updateMany({
				where: { id, setId },
				data: { sortOrder: index },
			}),
		),
	);
	await invalidatePhotoWallCache();
	return true;
}

export interface PhotoWallEntryRef {
	kind: "photo" | "set";
	id: string;
}

export async function reorderPhotoWallEntriesForActor(
	entries: PhotoWallEntryRef[],
	actor: Actor,
): Promise<boolean> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可调整照片墙顺序");
	if (!Array.isArray(entries) || entries.length === 0 || entries.length > 500) {
		return false;
	}
	const seen = new Set<string>();
	const normalized: PhotoWallEntryRef[] = [];
	for (const entry of entries) {
		if (!entry || typeof entry !== "object") return false;
		const { kind, id } = entry;
		if (kind !== "photo" && kind !== "set") return false;
		if (typeof id !== "string" || !id) return false;
		const key = `${kind}:${id}`;
		if (seen.has(key)) continue;
		seen.add(key);
		normalized.push({ kind, id });
	}
	if (normalized.length === 0) return false;
	const prisma = getPrisma();
	await prisma.$transaction(
		normalized.map((entry, index) =>
			entry.kind === "set"
				? prisma.photoSet.update({
						where: { id: entry.id },
						data: { sortOrder: index },
					})
				: prisma.photoWallItem.update({
						where: { id: entry.id },
						data: { sortOrder: index },
					}),
		),
	);
	await invalidatePhotoWallCache();
	return true;
}
