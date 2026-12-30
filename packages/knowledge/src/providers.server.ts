export interface EmbeddingConfig {
	apiKey: string;
	baseUrl: string;
	model: string;
}

export interface ChatMessage {
	role: "system" | "user" | "assistant";
	content: string;
}

export interface ChatConfig {
	apiKey: string;
	baseUrl: string;
	model: string;
	temperature?: number;
}

const EMBEDDING_DEFAULT_BASE_URL = "https://api.openai.com/v1";
const EMBEDDING_DEFAULT_MODEL = "text-embedding-3-small";
const EMBEDDING_BATCH_SIZE = 32;
const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const DEFAULT_RAG_CHAT_MODEL = "~z-ai/glm-latest:free";

function trimBaseUrl(baseUrl: string): string {
	return baseUrl.trim().replace(/\/+$/, "");
}

export function getEmbeddingConfig(): EmbeddingConfig | null {
	const apiKey =
		process.env.EMBEDDING_API_KEY?.trim() ||
		process.env.OPENAI_API_KEY?.trim() ||
		"";
	if (!apiKey) return null;
	const baseUrl =
		process.env.EMBEDDING_BASE_URL?.trim() || EMBEDDING_DEFAULT_BASE_URL;
	const model = process.env.EMBEDDING_MODEL?.trim() || EMBEDDING_DEFAULT_MODEL;
	return { apiKey, baseUrl: trimBaseUrl(baseUrl), model };
}

export function isEmbeddingConfigured(): boolean {
	return getEmbeddingConfig() !== null;
}

export function getChatConfig(): ChatConfig | null {
	const apiKey = process.env.OPENROUTER_API_KEY?.trim();
	if (!apiKey) return null;
	const model =
		process.env.OPENROUTER_RAG_MODEL?.trim() ||
		process.env.OPENROUTER_COVER_PROMPT_MODEL?.trim() ||
		DEFAULT_RAG_CHAT_MODEL;
	return { apiKey, baseUrl: OPENROUTER_BASE_URL, model };
}

export function isChatConfigured(): boolean {
	return getChatConfig() !== null;
}

export function chatEndpoint(config: ChatConfig): string {
	const base = trimBaseUrl(config.baseUrl);
	if (base.endsWith("/chat/completions")) return base;
	return `${base}/chat/completions`;
}

export function embeddingEndpoint(config: EmbeddingConfig): string {
	const base = trimBaseUrl(config.baseUrl);
	if (base.endsWith("/embeddings")) return base;
	return `${base}/embeddings`;
}

function isAnthropicBaseUrl(baseUrl: string | undefined): boolean {
	if (!baseUrl) return false;
	try {
		const host = new URL(trimBaseUrl(baseUrl)).hostname.toLowerCase();
		return host.endsWith("anthropic.com");
	} catch {
		return false;
	}
}

function anthropicMessagesEndpoint(baseUrl: string): string {
	const base = trimBaseUrl(baseUrl);
	if (base.endsWith("/messages")) return base;
	if (base.endsWith("/v1")) return `${base}/messages`;
	return `${base}/v1/messages`;
}

function providerHeaders(config: {
	apiKey: string;
	baseUrl?: string;
}): Record<string, string> {
	if (isAnthropicBaseUrl(config.baseUrl)) {
		return {
			"Content-Type": "application/json",
			"x-api-key": config.apiKey,
			"anthropic-version": "2023-06-01",
		};
	}
	return {
		"Content-Type": "application/json",
		Authorization: `Bearer ${config.apiKey}`,
		"HTTP-Referer": process.env.VITE_SITE_URL?.trim() || "https://dam.local",
		"X-Title": "DAM Knowledge RAG",
	};
}

function buildAnthropicChatBody(
	messages: readonly ChatMessage[],
	options: {
		model: string;
		maxTokens: number;
		temperature: number;
		stream: boolean;
	},
): Record<string, unknown> {
	const systemParts: string[] = [];
	const turns: Array<{ role: "user" | "assistant"; content: string }> = [];
	for (const message of messages) {
		if (message.role === "system") {
			systemParts.push(message.content);
			continue;
		}
		const last = turns[turns.length - 1];
		if (last && last.role === message.role) {
			last.content = `${last.content}\n\n${message.content}`;
		} else {
			turns.push({ role: message.role, content: message.content });
		}
	}
	if (turns.length === 0 || turns[0]?.role !== "user") {
		turns.unshift({ role: "user", content: "ping" });
	}
	return {
		model: options.model,
		messages: turns,
		max_tokens: options.maxTokens,
		temperature: options.temperature,
		...(systemParts.length > 0 ? { system: systemParts.join("\n\n") } : {}),
		stream: options.stream,
	};
}

function combineSignal(
	external: AbortSignal | undefined,
	timeoutMs: number,
): AbortSignal {
	const timeout = AbortSignal.timeout(timeoutMs);
	return external ? AbortSignal.any([external, timeout]) : timeout;
}

/**
 * OpenAI 兼容的 embedding 接口（支持 OpenAI / 硅基流动 / 智谱等兼容网关）。
 * 未配置或请求失败时返回 null，调用方降级为纯关键词检索。
 */
export async function embedTexts(
	inputs: readonly string[],
	configOverride?: EmbeddingConfig | null,
): Promise<{ vectors: number[][]; model: string } | null> {
	const config =
		configOverride === undefined ? getEmbeddingConfig() : configOverride;
	if (!config || inputs.length === 0) return null;
	const endpoint = embeddingEndpoint(config);
	const vectors: number[][] = [];
	try {
		for (
			let offset = 0;
			offset < inputs.length;
			offset += EMBEDDING_BATCH_SIZE
		) {
			const batch = inputs.slice(offset, offset + EMBEDDING_BATCH_SIZE);
			const response = await fetch(endpoint, {
				method: "POST",
				headers: providerHeaders(config),
				body: JSON.stringify({ model: config.model, input: batch }),
				signal: AbortSignal.timeout(20_000),
			});
			if (!response.ok) {
				console.warn(
					`[knowledge] embedding 请求失败：${response.status} ${response.statusText}`,
				);
				return null;
			}
			const payload = (await response.json()) as {
				data?: Array<{ index?: number; embedding?: number[] }>;
			};
			const rows = [...(payload.data ?? [])].sort(
				(left, right) => (left.index ?? 0) - (right.index ?? 0),
			);
			if (rows.length !== batch.length) {
				console.warn("[knowledge] embedding 返回数量不匹配");
				return null;
			}
			for (const row of rows) {
				if (!Array.isArray(row.embedding) || row.embedding.length === 0) {
					console.warn("[knowledge] embedding 返回格式异常");
					return null;
				}
				vectors.push(row.embedding);
			}
		}
		if (vectors.length === 0) return null;
		const dimension = vectors[0]?.length ?? 0;
		if (
			dimension === 0 ||
			vectors.some((vector) => vector.length !== dimension)
		) {
			console.warn("[knowledge] embedding 维度不一致");
			return null;
		}
		return { vectors, model: config.model };
	} catch (error) {
		console.warn(
			"[knowledge] embedding 请求异常：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}

export interface CompleteChatOptions {
	maxTokens?: number;
	temperature?: number;
	/** 不传时回退平台环境变量；传 null 表示明确不可用 */
	config?: ChatConfig | null;
	signal?: AbortSignal;
	/** 请求超时（毫秒），默认 20s；推理模型测试连接时可放宽 */
	timeoutMs?: number;
}

/** OpenAI 兼容对话补全；未配置或失败时返回 null，调用方走降级文案 */
export async function completeChat(
	messages: readonly ChatMessage[],
	options: CompleteChatOptions = {},
): Promise<{ content: string; model: string } | null> {
	const config =
		options.config === undefined ? getChatConfig() : options.config;
	if (!config) return null;
	try {
		const anthropic = isAnthropicBaseUrl(config.baseUrl);
		const temperature = options.temperature ?? config.temperature ?? 0.2;
		const maxTokens = options.maxTokens ?? 900;
		const response = await fetch(
			anthropic
				? anthropicMessagesEndpoint(config.baseUrl)
				: chatEndpoint(config),
			{
				method: "POST",
				headers: providerHeaders(config),
				body: anthropic
					? JSON.stringify(
							buildAnthropicChatBody(messages, {
								model: config.model,
								maxTokens,
								temperature,
								stream: false,
							}),
						)
					: JSON.stringify({
							model: config.model,
							messages,
							temperature,
							max_tokens: maxTokens,
							stream: false,
						}),
				signal: combineSignal(options.signal, options.timeoutMs ?? 20_000),
			},
		);
		if (!response.ok) {
			console.warn(
				`[knowledge] chat 请求失败：${response.status} ${response.statusText}`,
			);
			return null;
		}
		let content = "";
		if (anthropic) {
			const payload = (await response.json()) as {
				content?: Array<{ type?: string; text?: string }>;
			};
			content = (payload.content ?? [])
				.filter(
					(block) => block.type === "text" && typeof block.text === "string",
				)
				.map((block) => block.text ?? "")
				.join("");
		} else {
			const payload = (await response.json()) as {
				choices?: Array<{ message?: { content?: string | null } }>;
			};
			content = payload.choices?.[0]?.message?.content ?? "";
		}
		content = content.trim();
		if (!content) return null;
		return { content, model: config.model };
	} catch (error) {
		console.warn(
			"[knowledge] chat 请求异常：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}

interface StreamChunkPayload {
	choices?: Array<{
		delta?: { content?: string | null };
		message?: { content?: string | null };
	}>;
	type?: string;
	delta?: { type?: string; text?: string | null };
}

/**
 * OpenAI 兼容流式对话：逐段产出 content。
 * 请求失败或未配置时抛错，由调用方决定是否降级。
 */
export async function* streamChatCompletion(
	config: ChatConfig,
	messages: readonly ChatMessage[],
	options: {
		maxTokens?: number;
		temperature?: number;
		signal?: AbortSignal;
	} = {},
): AsyncGenerator<string> {
	const anthropic = isAnthropicBaseUrl(config.baseUrl);
	const temperature = options.temperature ?? config.temperature ?? 0.2;
	const maxTokens = options.maxTokens ?? 900;
	const response = await fetch(
		anthropic
			? anthropicMessagesEndpoint(config.baseUrl)
			: chatEndpoint(config),
		{
			method: "POST",
			headers: providerHeaders(config),
			body: anthropic
				? JSON.stringify(
						buildAnthropicChatBody(messages, {
							model: config.model,
							maxTokens,
							temperature,
							stream: true,
						}),
					)
				: JSON.stringify({
						model: config.model,
						messages,
						temperature,
						max_tokens: maxTokens,
						stream: true,
					}),
			signal: combineSignal(options.signal, 120_000),
		},
	);
	if (!response.ok || !response.body) {
		throw new Error(
			`chat 流式请求失败：${response.status} ${response.statusText}`,
		);
	}
	const reader = response.body.getReader();
	const decoder = new TextDecoder();
	let buffer = "";
	try {
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			buffer += decoder.decode(value, { stream: true });
			const lines = buffer.split(/\r?\n/);
			buffer = lines.pop() ?? "";
			for (const line of lines) {
				const trimmed = line.trim();
				if (!trimmed.startsWith("data:")) continue;
				const data = trimmed.slice(5).trim();
				if (!data || data === "[DONE]") continue;
				try {
					const payload = JSON.parse(data) as StreamChunkPayload;
					if (typeof payload.delta?.text === "string" && payload.delta.text) {
						yield payload.delta.text;
						continue;
					}
					const choice = payload.choices?.[0];
					const content =
						choice?.delta?.content ?? choice?.message?.content ?? "";
					if (content) yield content;
				} catch {
					// 忽略无法解析的 SSE 行
				}
			}
		}
	} finally {
		reader.releaseLock();
	}
}

export interface RerankConfig {
	apiKey: string;
	baseUrl: string;
	model: string;
}

export interface RerankResult {
	index: number;
	score: number;
}

/** Jina / Cohere / 硅基流动风格的重排接口；失败返回 null 由调用方保留 RRF 排序 */
export async function rerankDocuments(
	config: RerankConfig,
	query: string,
	documents: readonly string[],
	topN: number,
): Promise<RerankResult[] | null> {
	const base = trimBaseUrl(config.baseUrl);
	const endpoint = base.endsWith("/rerank") ? base : `${base}/rerank`;
	try {
		const response = await fetch(endpoint, {
			method: "POST",
			headers: providerHeaders(config),
			body: JSON.stringify({
				model: config.model,
				query,
				documents,
				top_n: topN,
			}),
			signal: AbortSignal.timeout(20_000),
		});
		if (!response.ok) {
			console.warn(
				`[knowledge] rerank 请求失败：${response.status} ${response.statusText}`,
			);
			return null;
		}
		const payload = (await response.json()) as {
			results?: Array<{
				index?: number;
				relevance_score?: number;
				score?: number;
			}>;
			data?: Array<{
				index?: number;
				relevance_score?: number;
				score?: number;
			}>;
		};
		const rows = payload.results ?? payload.data ?? [];
		const parsed: RerankResult[] = [];
		for (const row of rows) {
			if (typeof row.index !== "number") continue;
			const score =
				typeof row.relevance_score === "number"
					? row.relevance_score
					: typeof row.score === "number"
						? row.score
						: 0;
			parsed.push({ index: row.index, score });
		}
		if (parsed.length === 0) return null;
		return parsed
			.sort((left, right) => right.score - left.score)
			.slice(0, topN);
	} catch (error) {
		console.warn(
			"[knowledge] rerank 请求异常：",
			error instanceof Error ? error.message : error,
		);
		return null;
	}
}
