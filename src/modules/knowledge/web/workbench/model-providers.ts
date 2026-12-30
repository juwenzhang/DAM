import type { RagModelRole } from "@dam/contracts/knowledge/knowledge";

/**
 * 模型供应商预设（类似 cc switch）：选择供应商后自动填入接口地址与常用模型，
 * 用户仍可手动修改地址与模型名。新增供应商只需在此追加一项。
 */

export interface ModelProviderPreset {
	id: string;
	label: string;
	baseUrl: string;
	chat: string[];
	embedding: string[];
	rerank: string[];
}

export const MODEL_PROVIDER_CUSTOM_ID = "custom";

export const MODEL_PROVIDER_PRESETS: ModelProviderPreset[] = [
	{
		id: "deepseek",
		label: "DeepSeek",
		baseUrl: "https://api.deepseek.com/v1",
		chat: ["deepseek-chat", "deepseek-reasoner"],
		embedding: [],
		rerank: [],
	},
	{
		id: "openai",
		label: "OpenAI",
		baseUrl: "https://api.openai.com/v1",
		chat: ["gpt-4o-mini", "gpt-4o", "gpt-4.1-mini"],
		embedding: ["text-embedding-3-small", "text-embedding-3-large"],
		rerank: [],
	},
	{
		id: "openrouter",
		label: "OpenRouter",
		baseUrl: "https://openrouter.ai/api/v1",
		chat: [
			"openai/gpt-4o-mini",
			"anthropic/claude-3.5-sonnet",
			"google/gemini-flash-1.5",
		],
		embedding: ["openai/text-embedding-3-small"],
		rerank: [],
	},
	{
		id: "siliconflow",
		label: "硅基流动 SiliconFlow",
		baseUrl: "https://api.siliconflow.cn/v1",
		chat: ["deepseek-ai/DeepSeek-V3", "Qwen/Qwen2.5-7B-Instruct"],
		embedding: ["BAAI/bge-m3", "BAAI/bge-large-zh-v1.5"],
		rerank: ["BAAI/bge-reranker-v2-m3"],
	},
	{
		id: "dashscope",
		label: "通义千问 DashScope",
		baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1",
		chat: ["qwen-plus", "qwen-turbo", "qwen-max"],
		embedding: ["text-embedding-v3"],
		rerank: ["gte-rerank"],
	},
	{
		id: "zhipu",
		label: "智谱 GLM",
		baseUrl: "https://open.bigmodel.cn/api/paas/v4",
		chat: ["glm-4-flash", "glm-4-plus"],
		embedding: ["embedding-3"],
		rerank: [],
	},
	{
		id: "moonshot",
		label: "Moonshot",
		baseUrl: "https://api.moonshot.cn/v1",
		chat: ["moonshot-v1-8k", "moonshot-v1-32k"],
		embedding: [],
		rerank: [],
	},
];

function normalizeBaseUrl(value: string): string {
	return value.trim().replace(/\/+$/, "").toLowerCase();
}

export function detectModelProviderId(baseUrl: string): string {
	const normalized = normalizeBaseUrl(baseUrl);
	if (!normalized) return MODEL_PROVIDER_CUSTOM_ID;
	const found = MODEL_PROVIDER_PRESETS.find(
		(preset) => normalizeBaseUrl(preset.baseUrl) === normalized,
	);
	return found?.id ?? MODEL_PROVIDER_CUSTOM_ID;
}

export function findModelProviderPreset(
	id: string,
): ModelProviderPreset | null {
	return MODEL_PROVIDER_PRESETS.find((preset) => preset.id === id) ?? null;
}

export function modelsForProviderRole(
	preset: ModelProviderPreset,
	role: RagModelRole,
): string[] {
	if (role === "embedding") return preset.embedding;
	if (role === "rerank") return preset.rerank;
	return preset.chat;
}
