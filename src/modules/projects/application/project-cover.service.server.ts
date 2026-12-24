import { createHash } from "node:crypto";
import sharp from "sharp";
import { z } from "zod";
import {
	type Actor,
	assertPrimaryOwnerActor,
} from "#/modules/auth/contracts/actor";
import {
	imagekitUrl,
	projectCoverFolder,
} from "#/modules/media/domain/imagekit-paths";
import {
	type GeneratedCover,
	generateProjectCoverBuffer,
	type ProjectCoverPromptInput,
	resolveProjectCoverPrompt,
} from "#/modules/media/infrastructure/cover.server";
import {
	isImageKitConfigured,
	uploadToImageKit,
} from "#/modules/media/infrastructure/imagekit.server";
import type {
	ProjectCoverPreviewResult,
	ProjectCoverUploadResult,
} from "#/modules/projects/contracts/cover";
import { getPrisma } from "#/server/db/prisma.server";

const MAX_PROJECT_COVER_DATA_URL_LENGTH = 12 * 1024 * 1024;

const projectCoverMetaSchema = z.object({
	owner: z
		.string()
		.trim()
		.regex(
			/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/,
			"owner 只能包含字母、数字和连字符",
		),
	repo: z
		.string()
		.trim()
		.regex(
			/^[A-Za-z0-9._-]{1,100}$/,
			"repo 只能包含字母、数字、点、下划线和连字符",
		),
	title: z.string().trim().max(160).optional().default(""),
	description: z.string().trim().max(2000).optional().default(""),
	descriptionEn: z.string().trim().max(2000).optional().default(""),
	techStack: z
		.array(z.string().trim().min(1).max(60))
		.max(30)
		.optional()
		.default([]),
	status: z.enum(["building", "maintaining", "archived"]).optional(),
	star: z
		.object({
			situation: z.string().trim().max(2000).optional().default(""),
			task: z.string().trim().max(2000).optional().default(""),
			action: z.string().trim().max(2000).optional().default(""),
			result: z.string().trim().max(2000).optional().default(""),
		})
		.optional(),
	prompt: z.string().trim().max(1000).optional().default(""),
});

export type ProjectCoverMeta = z.infer<typeof projectCoverMetaSchema>;

function parseProjectCoverMeta(data: unknown): ProjectCoverMeta {
	const parsed = projectCoverMetaSchema.safeParse(data);
	if (!parsed.success) {
		throw new Error(
			parsed.error.issues
				.map((issue) => issue.message)
				.filter(Boolean)
				.join("；") || "作品集封面参数校验失败",
		);
	}
	return parsed.data;
}

function toPromptInput(meta: ProjectCoverMeta): ProjectCoverPromptInput {
	const fallbackTitle = `${meta.owner}/${meta.repo}`;
	return {
		slug: `${meta.owner}-${meta.repo}`,
		title: meta.title || fallbackTitle,
		description: meta.description || undefined,
		descriptionEn: meta.descriptionEn || undefined,
		techStack: meta.techStack,
		status: meta.status,
		star: meta.star,
		prompt: meta.prompt || undefined,
	};
}

export function parseProjectCoverData(data: unknown): {
	meta: ProjectCoverMeta;
	promptInput: ProjectCoverPromptInput;
} {
	const meta = parseProjectCoverMeta(data);
	return { meta, promptInput: toPromptInput(meta) };
}

function decodeCoverDataUrl(value: unknown): Buffer {
	if (typeof value !== "string" || !value.trim()) {
		throw new Error("请提供封面图片数据");
	}
	if (value.length > MAX_PROJECT_COVER_DATA_URL_LENGTH) {
		throw new Error("封面图片过大，请上传 8MB 以内的图片");
	}
	const match =
		/^data:image\/(?:webp|png|jpe?g);base64,([A-Za-z0-9+/=]+)$/i.exec(
			value.trim(),
		);
	if (!match) throw new Error("仅支持 WebP / PNG / JPEG 图片");
	const buffer = Buffer.from(match[1], "base64");
	if (buffer.length === 0) throw new Error("封面图片数据为空");
	return buffer;
}

export async function uploadProjectCoverImage(
	data: unknown,
	actor: Actor,
): Promise<ProjectCoverUploadResult> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可上传作品集封面");
	if (!data || typeof data !== "object") {
		throw new Error("无效的作品集封面上传参数");
	}
	const payload = data as {
		dataUrl?: unknown;
		source?: unknown;
		owner?: unknown;
		repo?: unknown;
		title?: unknown;
	};
	const meta = parseProjectCoverMeta(payload);
	const rawBuffer = decodeCoverDataUrl(payload.dataUrl);
	const source = payload.source === "generated" ? "generated" : "upload";
	if (!isImageKitConfigured()) {
		throw new Error(
			"ImageKit 未配置：请设置 IMAGEKIT_PRIVATE_KEY 与 IMAGEKIT_URL_ENDPOINT",
		);
	}

	let normalized: Buffer;
	try {
		normalized = await sharp(rawBuffer)
			.rotate()
			.resize(1200, 630, { fit: "cover", position: "centre" })
			.webp({ quality: 82 })
			.toBuffer();
	} catch (error) {
		throw new Error(
			`无法解析封面图片：${error instanceof Error ? error.message : "未知错误"}`,
		);
	}

	const bufferHash = createHash("sha256")
		.update(normalized)
		.digest("hex")
		.slice(0, 12);
	const key = `${meta.owner}-${meta.repo}`
		.toLowerCase()
		.replace(/[^a-z0-9._-]+/g, "-");
	const fileName = `${key}-${bufferHash}.webp`;
	const folder = projectCoverFolder(meta.owner, meta.repo);
	const uploaded = await uploadToImageKit({
		file: normalized,
		fileName,
		folder,
		tags: ["cover", "project", key],
		customMetadata: {
			title: meta.title || `${meta.owner}/${meta.repo}`,
			category: "cover",
			owner: meta.owner,
			repo: meta.repo,
			projectId: `${meta.owner}/${meta.repo}`,
			source,
		},
	});
	const path = uploaded.filePath;
	const prisma = getPrisma();
	const metaJson = {
		title: meta.title || `${meta.owner}/${meta.repo}`,
		owner: meta.owner,
		repo: meta.repo,
		source,
		width: 1200,
		height: 630,
		generatedBy: source === "generated" ? "editor" : "upload",
	};
	const asset = await prisma.mediaAsset.upsert({
		where: { path },
		create: {
			fileId: uploaded.fileId,
			path,
			kind: "cover",
			ownerType: "project",
			ownerId: `${meta.owner}/${meta.repo}`,
			meta: metaJson,
		},
		update: {
			fileId: uploaded.fileId,
			kind: "cover",
			ownerType: "project",
			ownerId: `${meta.owner}/${meta.repo}`,
			meta: metaJson,
		},
	});

	return {
		fileId: uploaded.fileId,
		path,
		url: uploaded.url || imagekitUrl(path),
		mediaAssetId: asset.id,
		width: 1200,
		height: 630,
		size: normalized.length,
	};
}

export async function generateProjectCoverPreview(
	data: unknown,
	actor: Actor,
): Promise<ProjectCoverPreviewResult> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可生成作品集封面预览");
	const { promptInput } = parseProjectCoverData(data);
	const generated = await generateProjectCoverBuffer(promptInput);
	return {
		dataUrl: `data:image/webp;base64,${generated.buffer.toString("base64")}`,
		source: generated.source,
		promptSource: generated.promptSource,
		promptHash: generated.promptHash,
		prompt: generated.prompt,
		mimeType: "image/webp",
		width: 1200,
		height: 630,
		size: generated.buffer.length,
	};
}

export async function suggestProjectCoverPrompt(
	data: unknown,
	actor: Actor,
): Promise<{ prompt: string; source: GeneratedCover["promptSource"] }> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可生成作品集封面提示词");
	const { promptInput } = parseProjectCoverData(data);
	const resolved = await resolveProjectCoverPrompt(promptInput, {
		forceAI: true,
	});
	return { prompt: resolved.rawPrompt, source: resolved.source };
}
