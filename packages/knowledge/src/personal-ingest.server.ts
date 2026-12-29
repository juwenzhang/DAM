import { randomUUID } from "node:crypto";
import {
	KNOWLEDGE_MAX_UPLOAD_BYTES,
	type KnowledgeDocumentSummary,
	type KnowledgeUploadInput,
	type KnowledgeUploadResult,
} from "@dam/contracts/knowledge/knowledge";
import {
	buildIndexedChunks,
	embeddingTextForChunk,
	hashContent,
} from "./chunking";
import {
	detectKnowledgeDocumentKind,
	loadKnowledgeDocumentBlocks,
} from "./loaders.server";
import { embedTexts } from "./providers.server";
import { detectMediaFileKind, profileDocumentResources } from "./resources";
import {
	findDocumentById,
	findOrCreateWorkspaceBase,
	upsertKnowledgeDocument,
} from "./store.server";
import { toDocumentSummary } from "./views.server";
import {
	missingRolesForResources,
	resolveWorkspaceProviders,
	roleLabel,
	type StoredWorkspaceConfig,
} from "./workspace-config.server";

function decodeBase64Payload(input: string): Buffer {
	const payload = input.includes(",")
		? input.slice(input.indexOf(",") + 1)
		: input;
	return Buffer.from(payload, "base64");
}

export interface IngestUploadedKnowledgeInput extends KnowledgeUploadInput {
	userId: string;
	storedConfig: StoredWorkspaceConfig;
}

export async function ingestUploadedKnowledgeDocument(
	input: IngestUploadedKnowledgeInput,
): Promise<KnowledgeUploadResult> {
	try {
		const fileName = input.fileName?.trim();
		if (!fileName) return { ok: false, error: "缺少文件名" };
		const buffer = decodeBase64Payload(input.contentBase64 ?? "");
		if (buffer.byteLength === 0) return { ok: false, error: "文件内容为空" };
		if (buffer.byteLength > KNOWLEDGE_MAX_UPLOAD_BYTES) {
			return {
				ok: false,
				error: `文件超过 ${Math.round(KNOWLEDGE_MAX_UPLOAD_BYTES / 1024 / 1024)}MB 上传限制`,
			};
		}

		const mediaKind = detectMediaFileKind(fileName, input.mimeType);
		if (mediaKind) {
			return {
				ok: false,
				error:
					mediaKind === "video"
						? "暂不支持直接上传视频文件（当前解析器仅支持 md / txt / html / pdf / docx）"
						: "暂不支持直接上传音频文件（当前解析器仅支持 md / txt / html / pdf / docx）",
			};
		}

		const kind = detectKnowledgeDocumentKind(fileName, input.mimeType);
		if (!kind) {
			return {
				ok: false,
				error: "暂不支持该文件类型，目前支持 md / txt / html / pdf / docx",
			};
		}

		const providers = resolveWorkspaceProviders(input.storedConfig);
		if (!providers.embedding) {
			return {
				ok: false,
				error:
					"尚未配置向量（embedding）模型，请先在配置页完成必要模型配置后再上传",
			};
		}

		const bytes = new Uint8Array(buffer);
		const profile = profileDocumentResources({
			kind,
			fileName,
			mimeType: input.mimeType,
			content: bytes,
		});
		const missingRoles = missingRolesForResources(
			input.storedConfig,
			profile.requiredRoles,
		);
		if (missingRoles.length > 0) {
			const roleNames = [...new Set(missingRoles)]
				.map((role) => roleLabel(role))
				.join("、");
			return {
				ok: false,
				error: `文档包含${profile.labels.join("、")}资源，但尚未配置${roleNames}，已限制上传；请先在配置页配置对应模型。`,
			};
		}

		const blocks = await loadKnowledgeDocumentBlocks(kind, bytes);
		if (blocks.length === 0) {
			return { ok: false, error: "未能从文档中提取到可用文本" };
		}

		if (kind === "pdf" && profile.hasImage) {
			const extractedTextLength = blocks
				.map((block) => block.text)
				.join("")
				.replace(/\s+/g, "").length;
			const detailed = profileDocumentResources({
				kind,
				fileName,
				mimeType: input.mimeType,
				content: bytes,
				extractedTextLength,
			});
			if (detailed.scannedPdf) {
				const missing = missingRolesForResources(input.storedConfig, [
					"vision",
				]);
				if (missing.length > 0) {
					return {
						ok: false,
						error:
							"检测到扫描版 PDF（缺少可提取文本，需要视觉模型 OCR），尚未配置视觉（vision）模型，已限制上传。",
					};
				}
			}
		}

		const chunks = buildIndexedChunks(blocks);
		if (chunks.length === 0) {
			return { ok: false, error: "文档切分后没有可用内容" };
		}

		const embeddings = await embedTexts(
			chunks.map(embeddingTextForChunk),
			providers.embedding.config,
		);
		const usedModel = embeddings?.model ?? null;
		const base = await findOrCreateWorkspaceBase(
			input.workspaceId,
			input.userId,
		);
		const firstHeading = blocks.find((block) => block.type === "heading")?.text;
		const title =
			input.title?.trim() ||
			firstHeading ||
			fileName.replace(/\.[^.]+$/, "") ||
			fileName;
		const contentHash = hashContent(
			blocks.map((block) => block.text).join("\n"),
		);
		const { documentId } = await upsertKnowledgeDocument({
			baseId: base.id,
			sourceKey: `upload:${randomUUID()}`,
			title,
			sourceType: kind,
			fileName,
			contentHash,
			metadata: {
				embeddingModel: usedModel,
				resourceLabels: profile.labels,
			},
			chunks: chunks.map((chunk, index) => ({
				content: chunk.content,
				headingPath: chunk.headingPath,
				blockType: chunk.blockType,
				page: chunk.page ?? null,
				tokenCount: chunk.tokenCount,
				contentHash: chunk.contentHash,
				embedding: embeddings?.vectors[index],
				embeddingModel: usedModel,
				metadata: {},
			})),
		});
		const row = await findDocumentById(documentId);
		if (!row) return { ok: false, error: "文档已保存但读取失败" };
		const document: KnowledgeDocumentSummary = toDocumentSummary(row);
		return { ok: true, document };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "文档解析失败",
		};
	}
}
