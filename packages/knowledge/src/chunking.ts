import { createHash } from "node:crypto";
import {
	chunkKnowledgeBlocks,
	type KnowledgeBlock,
	type KnowledgeChunkDraft,
	type KnowledgeChunkOptions,
} from "@dam/domain/knowledge/blocks";

export interface IndexedChunkDraft extends KnowledgeChunkDraft {
	contentHash: string;
}

export function hashContent(text: string): string {
	return createHash("sha256").update(text).digest("hex");
}

export function buildIndexedChunks(
	blocks: readonly KnowledgeBlock[],
	options: KnowledgeChunkOptions = {},
): IndexedChunkDraft[] {
	return chunkKnowledgeBlocks(blocks, options).map((chunk) => ({
		...chunk,
		contentHash: hashContent(chunk.content),
	}));
}

/** 向量化时把标题路径拼在正文前，提升标题语义的可检索性 */
export function embeddingTextForChunk(chunk: KnowledgeChunkDraft): string {
	return chunk.headingPath
		? `${chunk.headingPath}\n${chunk.content}`
		: chunk.content;
}
