/**
 * 知识库文档规范化块与切分规则（纯函数，无 IO 依赖）。
 */

export type KnowledgeBlockType =
	| "heading"
	| "paragraph"
	| "list"
	| "code"
	| "table"
	| "image"
	| "quote";

export interface KnowledgeBlock {
	type: KnowledgeBlockType;
	text: string;
	/** heading 级别（1-6），其他块类型忽略 */
	level?: number;
	/** 额外信息，例如代码语言、图片地址 */
	meta?: Record<string, string>;
}

export interface KnowledgeChunkDraft {
	content: string;
	headingPath: string;
	blockType: KnowledgeBlockType;
	page?: number | null;
	tokenCount: number;
}

export interface KnowledgeChunkOptions {
	/** 单块最大字符数（中文场景约等于 0.6-0.8 倍 token 数） */
	maxChars?: number;
	/** 相邻块重叠字符数，用于保持上下文连续 */
	overlapChars?: number;
}

const DEFAULT_MAX_CHARS = 900;
const DEFAULT_OVERLAP_CHARS = 120;

/** 粗略 token 估算：CJK 字符按 1 token，其他字符按 4 字符 1 token */
export function estimateTokens(text: string): number {
	const trimmed = text.trim();
	if (!trimmed) return 0;
	let cjk = 0;
	for (const char of trimmed) {
		const code = char.codePointAt(0) ?? 0;
		if (
			(code >= 0x3400 && code <= 0x9fff) ||
			(code >= 0xf900 && code <= 0xfaff)
		) {
			cjk += 1;
		}
	}
	const rest = trimmed.length - cjk;
	return Math.max(1, Math.round(cjk + rest / 4));
}

function normalizeText(text: string): string {
	return text
		.replace(/\r\n?/g, "\n")
		.replace(/[ \t]+/g, " ")
		.trim();
}

function splitLongText(text: string, maxChars: number): string[] {
	if (text.length <= maxChars) return [text];
	const segments: string[] = [];
	const lines = text.split("\n");
	let buffer = "";
	const flush = () => {
		if (buffer.trim()) segments.push(buffer.trim());
		buffer = "";
	};
	const pushChunk = (line: string) => {
		if (line.length <= maxChars) {
			if (buffer && buffer.length + line.length + 1 > maxChars) flush();
			buffer = buffer ? `${buffer}\n${line}` : line;
			return;
		}
		flush();
		const sentences = line.split(/(?<=[。！？.!?；;])\s*/);
		let piece = "";
		for (const sentence of sentences) {
			if (!sentence) continue;
			if (piece && piece.length + sentence.length > maxChars) {
				segments.push(piece.trim());
				piece = "";
			}
			if (sentence.length > maxChars) {
				for (let index = 0; index < sentence.length; index += maxChars) {
					segments.push(sentence.slice(index, index + maxChars).trim());
				}
				continue;
			}
			piece = piece ? `${piece}${sentence}` : sentence;
		}
		if (piece.trim()) segments.push(piece.trim());
	};
	for (const line of lines) pushChunk(line);
	flush();
	return segments.filter(Boolean);
}

function headingPathOf(
	stack: ReadonlyArray<{ level: number; text: string }>,
): string {
	return stack.map((item) => item.text).join(" > ");
}

function primaryBlockType(
	blocks: readonly KnowledgeBlock[],
): KnowledgeBlockType {
	if (blocks.some((block) => block.type === "table")) return "table";
	if (blocks.some((block) => block.type === "code")) return "code";
	return blocks[0]?.type ?? "paragraph";
}

/**
 * 将规范化块切成检索用 chunk：
 * - 按标题层级切分，记录 headingPath（用于引用与上下文）
 * - 表格 / 代码块优先整块保留，过长时才按字符切分
 * - 相邻块保留 overlapChars 的尾部重叠
 */
export function chunkKnowledgeBlocks(
	blocks: readonly KnowledgeBlock[],
	options: KnowledgeChunkOptions = {},
): KnowledgeChunkDraft[] {
	const maxChars = Math.max(200, options.maxChars ?? DEFAULT_MAX_CHARS);
	const overlapChars = Math.min(
		maxChars - 1,
		Math.max(0, options.overlapChars ?? DEFAULT_OVERLAP_CHARS),
	);
	const chunks: KnowledgeChunkDraft[] = [];
	const headingStack: Array<{ level: number; text: string }> = [];

	let buffer: KnowledgeBlock[] = [];
	let bufferChars = 0;
	let bufferPage: number | null = null;
	let previousContent = "";

	const flush = (allowOverlap: boolean) => {
		if (buffer.length === 0) return;
		const body = buffer
			.map((block) => block.text)
			.filter(Boolean)
			.join("\n\n");
		if (!body.trim()) {
			buffer = [];
			bufferChars = 0;
			return;
		}
		const overlapPrefix =
			allowOverlap && overlapChars > 0 && previousContent
				? previousContent.slice(-overlapChars)
				: "";
		const content = overlapPrefix
			? `${overlapPrefix}\n${body}`.trim()
			: body.trim();
		chunks.push({
			content,
			headingPath: headingPathOf(headingStack),
			blockType: primaryBlockType(buffer),
			page: bufferPage,
			tokenCount: estimateTokens(content),
		});
		previousContent = body;
		buffer = [];
		bufferChars = 0;
		bufferPage = null;
	};

	for (const rawBlock of blocks) {
		const text = normalizeText(rawBlock.text);
		if (!text) continue;

		if (rawBlock.type === "heading") {
			flush(false);
			previousContent = "";
			const level = Math.min(6, Math.max(1, rawBlock.level ?? 1));
			while (headingStack.length > 0) {
				const last = headingStack[headingStack.length - 1];
				if (last && last.level < level) break;
				headingStack.pop();
			}
			headingStack.push({ level, text });
			continue;
		}

		const isAtomic = rawBlock.type === "table" || rawBlock.type === "code";
		const segments = splitLongText(text, maxChars);
		for (const segment of segments) {
			if (buffer.length > 0 && bufferChars + segment.length + 2 > maxChars) {
				flush(true);
			}
			buffer.push({ ...rawBlock, text: segment });
			bufferChars += segment.length + (buffer.length > 1 ? 2 : 0);
			if (bufferPage === null && rawBlock.meta?.page) {
				const pageNumber = Number(rawBlock.meta.page);
				if (Number.isFinite(pageNumber)) bufferPage = pageNumber;
			}
			if (isAtomic || bufferChars >= maxChars) flush(true);
		}
	}
	flush(true);
	return chunks;
}
