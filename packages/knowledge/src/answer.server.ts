import type {
	KnowledgeAskResult,
	KnowledgeCitation,
	KnowledgeRetrievalMode,
	RagAnswerStreamEvent,
} from "@dam/contracts/knowledge/knowledge";
import { KNOWLEDGE_DEFAULT_TOP_K } from "@dam/contracts/knowledge/knowledge";
import {
	type ChatMessage,
	completeChat,
	embedTexts,
	streamChatCompletion,
} from "./providers.server";
import {
	type RetrievedChunk,
	retrieveKnowledgeChunks,
} from "./retrieval.server";
import { createKnowledgeQueryLog } from "./store.server";
import type {
	ResolvedRoleConfig,
	ResolvedWorkspaceProviders,
} from "./workspace-config.server";

const MAX_CHUNK_CHARS = 1200;
const MAX_CONTEXT_CHARS = 7000;
const MAX_HISTORY_MESSAGES = 8;
const MAX_HISTORY_CONTENT_CHARS = 900;

const NO_RESULTS_ANSWER =
	"在知识库中没有找到与这个问题相关的内容。可以换个说法，或先把相关文档添加到知识库。";

const SYSTEM_PROMPT = `你是 DAM 站内知识库助手。请仅依据提供的「参考资料」回答用户问题：
- 引用资料时在句末标注对应编号，例如 [1]；
- 如果资料不足以回答问题，直接说明「在知识库中没有找到足够的信息」，不要编造；
- 回答简洁准确，可以使用 Markdown。`;

export function snippetOf(text: string, maxChars = 200): string {
	const collapsed = text.replace(/\s+/g, " ").trim();
	if (collapsed.length <= maxChars) return collapsed;
	return `${collapsed.slice(0, maxChars)}…`;
}

function toCitation(chunk: RetrievedChunk): KnowledgeCitation {
	return {
		chunkId: chunk.chunkId,
		documentId: chunk.documentId,
		title: chunk.title,
		sourceType: chunk.sourceType,
		sourceUrl: chunk.sourceUrl,
		headingPath: chunk.headingPath,
		page: chunk.page,
		snippet: snippetOf(chunk.content),
	};
}

function buildPromptChunks(
	chunks: readonly RetrievedChunk[],
): { chunk: RetrievedChunk; text: string }[] {
	const selected: { chunk: RetrievedChunk; text: string }[] = [];
	let total = 0;
	for (const chunk of chunks) {
		const trimmed =
			chunk.content.length > MAX_CHUNK_CHARS
				? `${chunk.content.slice(0, MAX_CHUNK_CHARS)}…`
				: chunk.content;
		if (selected.length > 0 && total + trimmed.length > MAX_CONTEXT_CHARS) {
			break;
		}
		selected.push({ chunk, text: trimmed });
		total += trimmed.length;
	}
	return selected;
}

function buildFallbackAnswer(
	selected: readonly { chunk: RetrievedChunk }[],
): string {
	const lines = selected.slice(0, 3).map(({ chunk }, index) => {
		const label = chunk.headingPath
			? `《${chunk.title}》 · ${chunk.headingPath}`
			: `《${chunk.title}》`;
		return `[${index + 1}] ${label}\n${snippetOf(chunk.content, 220)}`;
	});
	return `对话模型暂不可用（未配置或请求失败），先列出最相关的资料片段：\n\n${lines.join("\n\n")}`;
}

async function rewriteQuery(
	question: string,
	queryRewrite: ResolvedRoleConfig | null,
): Promise<string> {
	if (!queryRewrite) return question;
	const completion = await completeChat(
		[
			{
				role: "system",
				content:
					"将用户问题改写为更适合知识库检索的简短查询语句，保留关键实体与术语，只输出改写后的查询，不要解释。",
			},
			{ role: "user", content: question },
		],
		{ config: queryRewrite.config, maxTokens: 120, temperature: 0 },
	);
	const rewritten = completion?.content
		?.split(/\r?\n/)[0]
		?.trim()
		?.replace(/^["'`]+|["'`]+$/g, "");
	if (!rewritten || rewritten.length > 400) return question;
	return rewritten;
}

export interface KnowledgeHistoryMessage {
	role: "user" | "assistant";
	content: string;
}

export interface AnswerKnowledgeStreamInput {
	question: string;
	baseIds: readonly string[];
	/** 归属当前工作区的 base ID；用于区分平台知识库与自定义存储 */
	workspaceBaseIds?: readonly string[];
	topK?: number;
	userId?: string | null;
	workspaceId?: string | null;
	conversationId?: string | null;
	scope: string;
	providers: ResolvedWorkspaceProviders;
	history?: readonly KnowledgeHistoryMessage[];
	onEvent?: (event: RagAnswerStreamEvent) => void | Promise<void>;
	signal?: AbortSignal;
	/** 评测等内部调用不需要写入使用埋点日志 */
	skipLog?: boolean;
}

export async function answerKnowledgeQuestionStream(
	input: AnswerKnowledgeStreamInput,
): Promise<KnowledgeAskResult> {
	const startedAt = Date.now();
	const topK = Math.max(1, Math.min(12, input.topK ?? KNOWLEDGE_DEFAULT_TOP_K));
	const emit = async (event: RagAnswerStreamEvent) => {
		if (input.onEvent) await input.onEvent(event);
	};

	const searchQuery = await rewriteQuery(
		input.question,
		input.providers.queryRewrite,
	);

	let queryEmbedding: number[] | null = null;
	if (input.providers.embedding) {
		const embedded = await embedTexts(
			[searchQuery],
			input.providers.embedding.config,
		);
		if (embedded) queryEmbedding = embedded.vectors[0] ?? null;
	}

	const { chunks, mode } = await retrieveKnowledgeChunks({
		baseIds: input.baseIds,
		workspaceBaseIds: input.workspaceBaseIds,
		query: searchQuery,
		queryEmbedding,
		topK,
		rerank: input.providers.rerank,
		storage: input.providers.storage,
	});

	const baseMeta = input.conversationId
		? { conversationId: input.conversationId }
		: {};
	await emit({
		type: "meta",
		...baseMeta,
		retrievalMode: mode,
	});

	if (chunks.length === 0) {
		const latencyMs = Date.now() - startedAt;
		await emit({ type: "citations", citations: [] });
		await emit({ type: "delta", content: NO_RESULTS_ANSWER });
		await emit({
			type: "done",
			...baseMeta,
			answer: NO_RESULTS_ANSWER,
			citations: [],
			retrievalMode: mode,
			chatUsed: false,
			latencyMs,
		});
		if (!input.skipLog) {
			await createKnowledgeQueryLog({
				userId: input.userId,
				workspaceId: input.workspaceId,
				question: input.question,
				scope: input.scope,
				answer: NO_RESULTS_ANSWER,
				citations: [],
				citationsCount: 0,
				retrievalMode: mode,
				chatUsed: false,
				latencyMs,
			});
		}
		return {
			answer: NO_RESULTS_ANSWER,
			citations: [],
			scope: input.scope as KnowledgeAskResult["scope"],
			retrievalMode: mode,
			chatUsed: false,
			latencyMs,
		};
	}

	const selected = buildPromptChunks(chunks);
	const citations = selected.map(({ chunk }) => toCitation(chunk));
	await emit({ type: "citations", citations });

	const context = selected
		.map(({ chunk, text }, index) => {
			const heading = chunk.headingPath ? ` · ${chunk.headingPath}` : "";
			const page = chunk.page ? ` · 第 ${chunk.page} 页` : "";
			return `[${index + 1}] 《${chunk.title}》${heading}${page}\n${text}`;
		})
		.join("\n\n");

	const messages: ChatMessage[] = [{ role: "system", content: SYSTEM_PROMPT }];
	const history = (input.history ?? []).slice(-MAX_HISTORY_MESSAGES);
	for (const item of history) {
		const content =
			item.content.length > MAX_HISTORY_CONTENT_CHARS
				? `${item.content.slice(0, MAX_HISTORY_CONTENT_CHARS)}…`
				: item.content;
		messages.push({ role: item.role, content });
	}
	messages.push({
		role: "user",
		content: `参考资料：\n${context}\n\n问题：${input.question}`,
	});

	const chatRole = input.providers.chat;
	let chatUsed = false;
	let answerText = "";

	if (chatRole && !input.signal?.aborted) {
		try {
			for await (const delta of streamChatCompletion(
				chatRole.config,
				messages,
				{ maxTokens: 900, temperature: 0.2, signal: input.signal },
			)) {
				if (!delta) continue;
				chatUsed = true;
				answerText += delta;
				await emit({ type: "delta", content: delta });
			}
			if (!answerText.trim()) {
				chatUsed = false;
				answerText = buildFallbackAnswer(selected);
				await emit({ type: "delta", content: answerText });
			}
		} catch (error) {
			if (input.signal?.aborted) throw error;
			console.warn(
				"[knowledge] chat 流式请求异常：",
				error instanceof Error ? error.message : error,
			);
			if (!answerText.trim()) {
				chatUsed = false;
				answerText = buildFallbackAnswer(selected);
				await emit({ type: "delta", content: answerText });
			}
		}
	} else {
		answerText = buildFallbackAnswer(selected);
		await emit({ type: "delta", content: answerText });
	}

	const latencyMs = Date.now() - startedAt;
	const retrievalMode: KnowledgeRetrievalMode = mode;
	await emit({
		type: "done",
		...baseMeta,
		answer: answerText,
		citations,
		retrievalMode,
		chatUsed,
		latencyMs,
	});
	if (!input.skipLog) {
		await createKnowledgeQueryLog({
			userId: input.userId,
			workspaceId: input.workspaceId,
			question: input.question,
			scope: input.scope,
			answer: answerText,
			citations: citations as unknown,
			citationsCount: citations.length,
			retrievalMode,
			chatUsed,
			latencyMs,
		});
	}

	return {
		answer: answerText,
		citations,
		scope: input.scope as KnowledgeAskResult["scope"],
		retrievalMode,
		chatUsed,
		latencyMs,
	};
}
