import ImageKit, { toFile } from "@imagekit/nodejs";
import { normalizeImageKitPath } from "#/modules/media/domain/imagekit-paths";

let client: ImageKit | null = null;

export function isImageKitConfigured(): boolean {
	return Boolean(
		process.env.IMAGEKIT_PRIVATE_KEY && process.env.IMAGEKIT_URL_ENDPOINT,
	);
}

export function getImageKitClient(): ImageKit {
	if (client) return client;
	const privateKey = process.env.IMAGEKIT_PRIVATE_KEY;
	if (!privateKey) {
		throw new Error("IMAGEKIT_PRIVATE_KEY 未配置");
	}
	client = new ImageKit({
		privateKey,
		timeout: 30_000,
		maxRetries: 1,
	});
	return client;
}

export interface ImageKitUploadInput {
	file: Buffer;
	fileName: string;
	folder: string;
	tags?: string[];
	customMetadata?: Record<string, unknown>;
}

export interface ImageKitUploadResult {
	fileId?: string;
	filePath: string;
	url?: string;
	name?: string;
}

export async function uploadToImageKit(
	input: ImageKitUploadInput,
): Promise<ImageKitUploadResult> {
	const sdk = getImageKitClient();
	const file = await toFile(input.file, input.fileName);

	const baseParams = {
		file,
		fileName: input.fileName,
		folder: input.folder,
		useUniqueFileName: false,
		tags: input.tags,
	};

	let response: Awaited<ReturnType<ImageKit["files"]["upload"]>>;
	try {
		response = await sdk.files.upload({
			...baseParams,
			customMetadata: input.customMetadata,
		});
	} catch (error) {
		// 控制台尚未创建 Custom Metadata 字段时，降级为不带 customMetadata 重试，
		// 元数据仍会保存在数据库 media_assets / posts 表里。
		if (input.customMetadata) {
			console.warn(
				"[imagekit] 带 customMetadata 上传失败，降级重试：",
				error instanceof Error ? error.message : error,
			);
			response = await sdk.files.upload(baseParams);
		} else {
			throw error;
		}
	}

	const filePath = response.filePath
		? normalizeImageKitPath(response.filePath)
		: `${normalizeImageKitPath(input.folder)}/${input.fileName}`;
	const url =
		response.url ||
		`${(process.env.IMAGEKIT_URL_ENDPOINT || "").replace(/\/+$/, "")}/${filePath}`;

	return {
		fileId: response.fileId,
		filePath,
		url,
		name: response.name,
	};
}

export async function fetchImageKitText(path: string): Promise<string | null> {
	if (!path) return null;
	const endpoint = (process.env.IMAGEKIT_URL_ENDPOINT || "").replace(
		/\/+$/,
		"",
	);
	if (!endpoint) return null;
	const url = `${endpoint}/${normalizeImageKitPath(path)}`;
	const response = await fetch(url, {
		headers: { Accept: "text/markdown, text/plain, */*" },
		signal: AbortSignal.timeout(15_000),
	});
	if (!response.ok) return null;
	return response.text();
}

export async function listImageKitFolderFileIds(
	folder: string,
): Promise<string[]> {
	const privateKey = process.env.IMAGEKIT_PRIVATE_KEY?.trim();
	if (!privateKey) return [];
	const auth = Buffer.from(`${privateKey}:`).toString("base64");
	const normalized = `/${normalizeImageKitPath(folder)}`;
	const fileIds: string[] = [];
	const limit = 100;
	for (let skip = 0; skip < 1000; skip += limit) {
		const url = new URL("https://api.imagekit.io/v1/files");
		url.searchParams.set("path", normalized);
		url.searchParams.set("limit", String(limit));
		url.searchParams.set("skip", String(skip));
		const response = await fetch(url, {
			headers: { Authorization: `Basic ${auth}` },
			signal: AbortSignal.timeout(15_000),
		});
		if (!response.ok) {
			throw new Error(
				`ImageKit list failed: ${response.status} ${response.statusText}`,
			);
		}
		const items = (await response.json()) as Array<{
			type?: string;
			fileId?: string;
		}>;
		for (const item of items) {
			if (item.fileId) fileIds.push(item.fileId);
		}
		if (items.length < limit) break;
	}
	return fileIds;
}

export async function deleteImageKitFiles(
	fileIds: string[],
): Promise<{ deleted: string[]; errors: string[] }> {
	const uniqueIds = Array.from(new Set(fileIds.filter(Boolean)));
	const result: { deleted: string[]; errors: string[] } = {
		deleted: [],
		errors: [],
	};
	if (uniqueIds.length === 0 || !isImageKitConfigured()) return result;
	const sdk = getImageKitClient();
	for (const fileId of uniqueIds) {
		try {
			await sdk.files.delete(fileId);
			result.deleted.push(fileId);
		} catch (error) {
			result.errors.push(
				`${fileId}: ${error instanceof Error ? error.message : String(error)}`,
			);
		}
	}
	return result;
}
