import path from "node:path";
import {
	type Actor,
	assertActorPermission,
	assertSignedInActor,
} from "#/modules/auth/contracts/actor";
import {
	IMAGEKIT_DIRS,
	normalizeImageKitPath,
} from "#/modules/media/domain/imagekit-paths";
import {
	isImageKitConfigured,
	uploadToImageKit,
} from "#/modules/media/infrastructure/imagekit.server";
import { getPrisma } from "#/server/db/prisma.server";

const ALLOWED_FOLDER_ROOTS = new Set<string>(Object.values(IMAGEKIT_DIRS));
const ALLOWED_OWNER_TYPES = new Set(["post", "site", "project", "experience"]);

export const MEDIA_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;

export interface UploadMediaInput {
	file: Buffer;
	fileName?: string;
	folder: string;
	tags?: string[];
	customMetadata?: Record<string, string>;
	ownerType?: string;
	ownerId?: string;
	kind?: string;
}

export interface UploadMediaResult {
	fileId?: string;
	filePath: string;
	url?: string;
	name?: string;
	mediaAssetId?: string;
}

function sanitizeFileName(input: string | undefined, fallback: string): string {
	const base = path.basename((input || fallback).trim());
	if (!base || base === "." || base === "..") {
		throw new Error("无效的文件名");
	}
	return base;
}

function normalizeUploadFolder(folder: string): string {
	const trimmed = folder.trim();
	if (!trimmed) throw new Error("folder 不能为空");
	const normalized = `/${normalizeImageKitPath(trimmed).replace(/\/+$/g, "")}`;
	if (normalized.includes("..")) {
		throw new Error("folder 不能包含 ..");
	}
	const root = normalized.split("/")[1];
	if (!ALLOWED_FOLDER_ROOTS.has(root)) {
		throw new Error(
			`folder 必须位于允许的 ImageKit 目录下：${Array.from(ALLOWED_FOLDER_ROOTS).join(" / ")}`,
		);
	}
	return normalized;
}

export async function uploadMediaForActor(
	actor: Actor,
	input: UploadMediaInput,
): Promise<UploadMediaResult> {
	assertSignedInActor(actor, "请先登录后上传媒体");
	assertActorPermission(actor, "media:write");
	if (!isImageKitConfigured()) {
		throw new Error(
			"ImageKit 未配置：请设置 IMAGEKIT_PRIVATE_KEY 与 IMAGEKIT_URL_ENDPOINT",
		);
	}
	if (input.file.length === 0) {
		throw new Error("上传文件为空");
	}
	if (input.file.length > MEDIA_UPLOAD_MAX_BYTES) {
		throw new Error(
			`文件过大，最大支持 ${Math.floor(MEDIA_UPLOAD_MAX_BYTES / 1024 / 1024)}MB`,
		);
	}
	const folder = normalizeUploadFolder(input.folder);
	const fileName = sanitizeFileName(input.fileName, "upload.bin");
	const tags = (input.tags ?? [])
		.map((tag) => tag.trim())
		.filter(Boolean)
		.slice(0, 20);
	const uploaded = await uploadToImageKit({
		file: input.file,
		fileName,
		folder,
		tags: tags.length > 0 ? tags : undefined,
		customMetadata: input.customMetadata,
	});

	let mediaAssetId: string | undefined;
	if (input.ownerType || input.ownerId) {
		if (!input.ownerType || !input.ownerId) {
			throw new Error("ownerType 与 ownerId 必须同时提供");
		}
		if (!ALLOWED_OWNER_TYPES.has(input.ownerType)) {
			throw new Error("ownerType 不合法");
		}
		const kind = input.kind?.trim() || "image";
		const meta = {
			description: input.customMetadata?.description ?? "",
			tags,
			...input.customMetadata,
		};
		const prisma = getPrisma();
		const asset = await prisma.mediaAsset.upsert({
			where: { path: uploaded.filePath },
			create: {
				fileId: uploaded.fileId,
				path: uploaded.filePath,
				kind,
				ownerType: input.ownerType,
				ownerId: input.ownerId,
				meta,
			},
			update: {
				fileId: uploaded.fileId,
				kind,
				ownerType: input.ownerType,
				ownerId: input.ownerId,
				meta,
			},
		});
		mediaAssetId = asset.id;
	}

	return { ...uploaded, mediaAssetId };
}
