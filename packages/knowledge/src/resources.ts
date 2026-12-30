import type {
	KnowledgeDocumentKind,
	RagModelRole,
} from "@dam/contracts/knowledge/knowledge";

export interface KnowledgeResourceProfile {
	hasImage: boolean;
	hasVideo: boolean;
	hasAudio: boolean;
	scannedPdf: boolean;
	/** 处理这些资源所需、但可能尚未配置的模型角色 */
	requiredRoles: RagModelRole[];
	/** 面向用户的资源描述，用于拦截提示 */
	labels: string[];
}

export interface ProfileDocumentResourcesInput {
	kind: KnowledgeDocumentKind;
	fileName: string;
	mimeType?: string;
	content: Uint8Array;
	/** 已提取文本时传入，用于判断扫描版 PDF */
	extractedTextLength?: number;
}

const IMAGE_PATTERNS = [/!\[[^\]]*\]\([^)]+\)/i, /<img\b/i];
const VIDEO_PATTERNS = [
	/<video\b/i,
	/<source\b[^>]*type=["']video/i,
	/\.(?:mp4|webm|mov|m4v|mkv|avi)(?:[?#"\s)]|$)/i,
	/(?:youtube\.com|youtu\.be|bilibili\.com|vimeo\.com)/i,
];
const AUDIO_PATTERNS = [
	/<audio\b/i,
	/\.(?:mp3|wav|m4a|ogg|flac|aac)(?:[?#"\s)]|$)/i,
];
const PDF_IMAGE_PATTERN = /\/Subtype\s*\/Image\b/g;

function latin1Text(content: Uint8Array): string {
	return Buffer.from(content).toString("latin1");
}

function decodeText(content: Uint8Array): string {
	return new TextDecoder("utf-8", { fatal: false }).decode(content);
}

export function profileDocumentResources(
	input: ProfileDocumentResourcesInput,
): KnowledgeResourceProfile {
	let hasImage = false;
	let hasVideo = false;
	let hasAudio = false;
	let scannedPdf = false;

	if (input.kind === "markdown" || input.kind === "html") {
		const text = decodeText(input.content);
		hasImage = IMAGE_PATTERNS.some((pattern) => pattern.test(text));
		hasVideo = VIDEO_PATTERNS.some((pattern) => pattern.test(text));
		hasAudio = AUDIO_PATTERNS.some((pattern) => pattern.test(text));
	} else if (input.kind === "pdf") {
		const raw = latin1Text(input.content);
		const imageMatches = raw.match(PDF_IMAGE_PATTERN);
		hasImage = (imageMatches?.length ?? 0) > 0;
		hasVideo = false;
		hasAudio = false;
		if (
			hasImage &&
			input.extractedTextLength !== undefined &&
			input.extractedTextLength < 80
		) {
			scannedPdf = true;
		}
	} else if (input.kind === "docx") {
		// DOCX 是 zip 容器，媒体文件路径以明文出现在本地文件头中
		const raw = latin1Text(input.content);
		hasImage = raw.includes("word/media/") || raw.includes("word/media\\");
		hasVideo = raw.includes("word/media/") && /\.(?:mp4|webm|mov)\b/i.test(raw);
	}

	const requiredRoles: RagModelRole[] = [];
	const labels: string[] = [];
	if (hasImage) {
		requiredRoles.push("vision");
		labels.push(scannedPdf ? "扫描版 PDF / 图片" : "图片");
	}
	if (hasVideo) {
		requiredRoles.push("video");
		labels.push("视频");
	}
	if (hasAudio) {
		requiredRoles.push("audio");
		labels.push("音频");
	}
	return {
		hasImage,
		hasVideo,
		hasAudio,
		scannedPdf,
		requiredRoles: [...new Set(requiredRoles)],
		labels,
	};
}

/** 直接上传的音视频文件给出明确提示（即使配置了模型，当前解析器也不支持） */
export function detectMediaFileKind(
	fileName: string,
	mimeType?: string,
): "video" | "audio" | null {
	const mime = (mimeType ?? "").toLowerCase();
	const ext = fileName.toLowerCase().split(".").pop() ?? "";
	if (
		mime.startsWith("video/") ||
		["mp4", "webm", "mov", "m4v", "mkv", "avi"].includes(ext)
	) {
		return "video";
	}
	if (
		mime.startsWith("audio/") ||
		["mp3", "wav", "m4a", "ogg", "flac", "aac"].includes(ext)
	) {
		return "audio";
	}
	return null;
}
