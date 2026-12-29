import {
	createCipheriv,
	createDecipheriv,
	createHash,
	randomBytes,
} from "node:crypto";
import type {
	RagModelConfigInput,
	RagModelConfigSource,
	RagModelConfigView,
	RagModelRole,
	RagModelTestResult,
	RagStorageConfigView,
	RagStorageKind,
	RagStorageTestResult,
	RagWorkspaceConfigInput,
	RagWorkspaceConfigView,
} from "@dam/contracts/knowledge/knowledge";
import {
	RAG_MODEL_ROLES,
	RAG_REQUIRED_MODEL_ROLES,
} from "@dam/contracts/knowledge/knowledge";
import { assertHostAllowed } from "@dam/server-kit/security/remote-network";
import {
	type ChatConfig,
	completeChat,
	type EmbeddingConfig,
	embedTexts,
	rerankDocuments,
} from "./providers.server";

const ENCRYPTION_PREFIX = "v1:";
const STORAGE_NOTE =
	"第三方存储地址会加密保存；当前版本的索引与检索仍读写平台内置 Postgres 存储，自定义 Postgres + pgvector 读写将在后续版本切换。";
const ROLE_LABELS: Record<RagModelRole, string> = {
	chat: "对话模型",
	embedding: "向量模型",
	rerank: "重排模型",
	judge: "判定模型",
	queryRewrite: "查询改写模型",
	vision: "视觉模型",
	video: "视频模型",
	audio: "音频模型",
};

export interface StoredModelEntry {
	provider?: string;
	baseUrl?: string;
	model?: string;
	apiKeyEncrypted?: string;
	temperature?: number;
}

export interface StoredStorageConfig {
	dataStoreUrlEncrypted?: string;
	vectorStoreUrlEncrypted?: string;
}

export interface StoredWorkspaceConfig {
	models?: Partial<Record<RagModelRole, StoredModelEntry>>;
	storage?: StoredStorageConfig;
}

export interface ResolvedRoleConfig {
	config: ChatConfig;
	source: RagModelConfigSource;
}

export interface ResolvedWorkspaceProviders {
	chat: ResolvedRoleConfig | null;
	embedding: ResolvedRoleConfig | null;
	rerank: ResolvedRoleConfig | null;
	judge: ResolvedRoleConfig | null;
	queryRewrite: ResolvedRoleConfig | null;
	vision: ResolvedRoleConfig | null;
	video: ResolvedRoleConfig | null;
	audio: ResolvedRoleConfig | null;
	storage: { dataStoreUrl: string | null; vectorStoreUrl: string | null };
}

function configSecret(): string {
	return (
		process.env.RAG_CONFIG_SECRET?.trim() ||
		process.env.AUTH_SESSION_SECRET?.trim() ||
		process.env.SUPABASE_JWT_SECRET?.trim() ||
		"dam-local-rag-config-secret"
	);
}

function configKey(): Buffer {
	return createHash("sha256").update(configSecret()).digest();
}

export function encryptSecret(plain: string): string {
	const iv = randomBytes(12);
	const cipher = createCipheriv("aes-256-gcm", configKey(), iv);
	const encrypted = Buffer.concat([
		cipher.update(plain, "utf8"),
		cipher.final(),
	]);
	const tag = cipher.getAuthTag();
	return `${ENCRYPTION_PREFIX}${Buffer.concat([iv, tag, encrypted]).toString("base64")}`;
}

export function decryptSecret(encrypted: string | undefined): string | null {
	if (!encrypted?.startsWith(ENCRYPTION_PREFIX)) return null;
	try {
		const raw = Buffer.from(
			encrypted.slice(ENCRYPTION_PREFIX.length),
			"base64",
		);
		if (raw.length <= 28) return null;
		const iv = raw.subarray(0, 12);
		const tag = raw.subarray(12, 28);
		const data = raw.subarray(28);
		const decipher = createDecipheriv("aes-256-gcm", configKey(), iv);
		decipher.setAuthTag(tag);
		return Buffer.concat([decipher.update(data), decipher.final()]).toString(
			"utf8",
		);
	} catch {
		return null;
	}
}

export function maskSecret(secret: string): string {
	if (secret.length <= 8) return "••••••••";
	return `${secret.slice(0, 3)}••••${secret.slice(-4)}`;
}

export function inferProvider(baseUrl: string): string {
	try {
		const host = new URL(baseUrl).hostname.toLowerCase();
		if (host.endsWith("openai.com")) return "openai";
		if (host.endsWith("openrouter.ai")) return "openrouter";
		if (host.endsWith("siliconflow.cn")) return "siliconflow";
		return host;
	} catch {
		return "custom";
	}
}

function asRecord(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null
		? (value as Record<string, unknown>)
		: {};
}

function trimmedString(value: unknown): string | undefined {
	return typeof value === "string" && value.trim() !== ""
		? value.trim()
		: undefined;
}

export function parseStoredWorkspaceConfig(
	raw: unknown,
): StoredWorkspaceConfig {
	const root = asRecord(raw);
	const modelsRaw = asRecord(root.models);
	const models: Partial<Record<RagModelRole, StoredModelEntry>> = {};
	for (const role of RAG_MODEL_ROLES) {
		const entry = asRecord(modelsRaw[role]);
		const baseUrl = trimmedString(entry.baseUrl);
		const model = trimmedString(entry.model);
		const apiKeyEncrypted = trimmedString(entry.apiKeyEncrypted);
		const provider = trimmedString(entry.provider);
		if (!baseUrl && !model && !apiKeyEncrypted) continue;
		const temperature =
			typeof entry.temperature === "number" &&
			Number.isFinite(entry.temperature)
				? Math.min(Math.max(entry.temperature, 0), 2)
				: undefined;
		models[role] = {
			provider,
			baseUrl,
			model,
			apiKeyEncrypted,
			temperature,
		};
	}
	const storageRaw = asRecord(root.storage);
	const storage: StoredStorageConfig = {};
	const dataStoreUrlEncrypted = trimmedString(storageRaw.dataStoreUrlEncrypted);
	const vectorStoreUrlEncrypted = trimmedString(
		storageRaw.vectorStoreUrlEncrypted,
	);
	if (dataStoreUrlEncrypted)
		storage.dataStoreUrlEncrypted = dataStoreUrlEncrypted;
	if (vectorStoreUrlEncrypted) {
		storage.vectorStoreUrlEncrypted = vectorStoreUrlEncrypted;
	}
	return { models, storage };
}

export function storedConfigToJson(
	stored: StoredWorkspaceConfig,
): Record<string, unknown> {
	const models: Record<string, unknown> = {};
	for (const role of RAG_MODEL_ROLES) {
		const entry = stored.models?.[role];
		if (!entry) continue;
		models[role] = {
			...(entry.provider ? { provider: entry.provider } : {}),
			baseUrl: entry.baseUrl ?? "",
			model: entry.model ?? "",
			...(entry.apiKeyEncrypted
				? { apiKeyEncrypted: entry.apiKeyEncrypted }
				: {}),
			...(entry.temperature !== undefined
				? { temperature: entry.temperature }
				: {}),
		};
	}
	const storage: Record<string, unknown> = {};
	if (stored.storage?.dataStoreUrlEncrypted) {
		storage.dataStoreUrlEncrypted = stored.storage.dataStoreUrlEncrypted;
	}
	if (stored.storage?.vectorStoreUrlEncrypted) {
		storage.vectorStoreUrlEncrypted = stored.storage.vectorStoreUrlEncrypted;
	}
	return { models, storage };
}

function platformRoleConfig(role: RagModelRole): ChatConfig | null {
	if (role === "chat") {
		const apiKey = process.env.OPENROUTER_API_KEY?.trim();
		if (!apiKey) return null;
		const model =
			process.env.OPENROUTER_RAG_MODEL?.trim() ||
			process.env.OPENROUTER_COVER_PROMPT_MODEL?.trim() ||
			"~z-ai/glm-latest:free";
		return {
			apiKey,
			baseUrl: "https://openrouter.ai/api/v1",
			model,
		};
	}
	if (role === "embedding") {
		const apiKey =
			process.env.EMBEDDING_API_KEY?.trim() ||
			process.env.OPENAI_API_KEY?.trim() ||
			"";
		if (!apiKey) return null;
		return {
			apiKey,
			baseUrl:
				process.env.EMBEDDING_BASE_URL?.trim().replace(/\/+$/, "") ||
				"https://api.openai.com/v1",
			model: process.env.EMBEDDING_MODEL?.trim() || "text-embedding-3-small",
		};
	}
	return null;
}

function workspaceRoleConfig(
	stored: StoredWorkspaceConfig,
	role: RagModelRole,
): { config: ChatConfig; hasApiKey: boolean; entry: StoredModelEntry } | null {
	const entry = stored.models?.[role];
	if (!entry?.baseUrl || !entry.model) return null;
	const apiKey = decryptSecret(entry.apiKeyEncrypted);
	return {
		config: {
			apiKey: apiKey ?? "",
			baseUrl: entry.baseUrl,
			model: entry.model,
			temperature: entry.temperature,
		},
		hasApiKey: Boolean(apiKey),
		entry,
	};
}

function resolveRole(
	stored: StoredWorkspaceConfig,
	role: RagModelRole,
): ResolvedRoleConfig | null {
	const workspaceRole = workspaceRoleConfig(stored, role);
	if (workspaceRole?.hasApiKey) {
		return { config: workspaceRole.config, source: "workspace" };
	}
	const platform = platformRoleConfig(role);
	if (platform) return { config: platform, source: "platform" };
	return null;
}

function storageHost(url: string | null): string | null {
	if (!url) return null;
	try {
		return new URL(url).host;
	} catch {
		return null;
	}
}

export function resolveWorkspaceProviders(
	stored: StoredWorkspaceConfig,
): ResolvedWorkspaceProviders {
	return {
		chat: resolveRole(stored, "chat"),
		embedding: resolveRole(stored, "embedding"),
		rerank: resolveRole(stored, "rerank"),
		judge: resolveRole(stored, "judge"),
		queryRewrite: resolveRole(stored, "queryRewrite"),
		vision: resolveRole(stored, "vision"),
		video: resolveRole(stored, "video"),
		audio: resolveRole(stored, "audio"),
		storage: {
			dataStoreUrl:
				decryptSecret(stored.storage?.dataStoreUrlEncrypted) ?? null,
			vectorStoreUrl:
				decryptSecret(stored.storage?.vectorStoreUrlEncrypted) ?? null,
		},
	};
}

function modelRoleView(
	stored: StoredWorkspaceConfig,
	role: RagModelRole,
): RagModelConfigView {
	const workspaceRole = workspaceRoleConfig(stored, role);
	if (workspaceRole) {
		const apiKey = workspaceRole.config.apiKey;
		return {
			provider:
				workspaceRole.entry.provider ||
				inferProvider(workspaceRole.entry.baseUrl ?? ""),
			baseUrl: workspaceRole.entry.baseUrl ?? "",
			model: workspaceRole.entry.model ?? "",
			configured: workspaceRole.hasApiKey,
			source: "workspace",
			hasApiKey: workspaceRole.hasApiKey,
			apiKeyHint: apiKey ? maskSecret(apiKey) : null,
			temperature: workspaceRole.entry.temperature ?? null,
		};
	}
	const platform = platformRoleConfig(role);
	if (platform) {
		return {
			provider: inferProvider(platform.baseUrl),
			baseUrl: platform.baseUrl,
			model: platform.model,
			configured: true,
			source: "platform",
			hasApiKey: true,
			apiKeyHint: null,
			temperature: null,
		};
	}
	return {
		provider: "",
		baseUrl: "",
		model: "",
		configured: false,
		source: null,
		hasApiKey: false,
		apiKeyHint: null,
		temperature: null,
	};
}

export function buildStorageView(
	stored: StoredWorkspaceConfig,
): RagStorageConfigView {
	const dataStoreUrl = decryptSecret(stored.storage?.dataStoreUrlEncrypted);
	const vectorStoreUrl = decryptSecret(stored.storage?.vectorStoreUrlEncrypted);
	return {
		dataStoreConfigured: Boolean(dataStoreUrl),
		dataStoreHost: storageHost(dataStoreUrl),
		vectorStoreConfigured: Boolean(vectorStoreUrl),
		vectorStoreHost: storageHost(vectorStoreUrl),
		note: STORAGE_NOTE,
	};
}

export function buildWorkspaceConfigView(
	stored: StoredWorkspaceConfig,
): RagWorkspaceConfigView {
	const models: Partial<Record<RagModelRole, RagModelConfigView>> = {};
	for (const role of RAG_MODEL_ROLES) {
		models[role] = modelRoleView(stored, role);
	}
	const missingRoles = RAG_REQUIRED_MODEL_ROLES.filter(
		(role) => !models[role]?.configured,
	);
	return {
		models,
		storage: buildStorageView(stored),
		ready: missingRoles.length === 0,
		missingRoles: [...missingRoles],
	};
}

export function isModelRoleConfigured(
	stored: StoredWorkspaceConfig,
	role: RagModelRole,
): boolean {
	return modelRoleView(stored, role).configured;
}

export function missingRolesForResources(
	stored: StoredWorkspaceConfig,
	roles: readonly RagModelRole[],
): RagModelRole[] {
	const unique = [...new Set(roles)];
	return unique.filter((role) => !isModelRoleConfigured(stored, role));
}

export function roleLabel(role: RagModelRole): string {
	return ROLE_LABELS[role];
}

export function resourceRoleLabel(role: RagModelRole): string {
	return ROLE_LABELS[role];
}

function validateModelUrlSync(baseUrl: string): URL {
	let parsed: URL;
	try {
		parsed = new URL(baseUrl);
	} catch {
		throw new Error("接口地址不是合法 URL");
	}
	if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
		throw new Error("接口地址仅支持 http / https");
	}
	return parsed;
}

function validateStorageUrlSync(kind: RagStorageKind, rawUrl: string): URL {
	let parsed: URL;
	try {
		parsed = new URL(rawUrl);
	} catch {
		throw new Error("存储地址不是合法 URL");
	}
	const allowed =
		kind === "data"
			? ["postgres:", "postgresql:"]
			: ["postgres:", "postgresql:", "http:", "https:"];
	if (!allowed.includes(parsed.protocol)) {
		throw new Error(
			kind === "data"
				? "data-store 目前仅支持 postgres / postgresql 连接串"
				: "vector-store 支持 postgres / postgresql 或 http(s) 地址",
		);
	}
	return parsed;
}

function trimUrl(value: string): string {
	return value.trim().replace(/^['"`<]+|['"`>]+$/g, "");
}

export function extractStorageHost(url: string): string | null {
	return storageHost(url);
}

export type MergeWorkspaceConfigResult =
	| { ok: true; stored: StoredWorkspaceConfig; config: RagWorkspaceConfigInput }
	| { ok: false; error: string };

export async function mergeWorkspaceConfig(
	existingRaw: unknown,
	input: RagWorkspaceConfigInput,
): Promise<MergeWorkspaceConfigResult> {
	const existing = parseStoredWorkspaceConfig(existingRaw);
	const nextModels: Partial<Record<RagModelRole, StoredModelEntry>> = {
		...(existing.models ?? {}),
	};
	const inputModels = input.models ?? {};
	for (const role of RAG_MODEL_ROLES) {
		const rawEntry = (inputModels as Record<string, unknown>)[role];
		if (rawEntry === undefined) continue;
		const entry =
			typeof rawEntry === "object" && rawEntry !== null
				? (rawEntry as RagModelConfigInput)
				: ({} as RagModelConfigInput);
		const baseUrl = trimUrl(
			typeof entry.baseUrl === "string" ? entry.baseUrl : "",
		);
		const model = trimmedString(entry.model) ?? "";
		if (!baseUrl && !model) {
			delete nextModels[role];
			continue;
		}
		if (!baseUrl || !model) {
			return {
				ok: false,
				error: `${ROLE_LABELS[role]}需要同时填写接口地址与模型名`,
			};
		}
		let parsed: URL;
		try {
			parsed = validateModelUrlSync(baseUrl);
		} catch (error) {
			return {
				ok: false,
				error: `${ROLE_LABELS[role]}：${error instanceof Error ? error.message : "地址无效"}`,
			};
		}
		try {
			await assertHostAllowed(parsed.hostname);
		} catch (error) {
			return {
				ok: false,
				error: `${ROLE_LABELS[role]}：${error instanceof Error ? error.message : "地址不允许访问"}`,
			};
		}
		const prev = nextModels[role];
		const apiKeyInput =
			typeof entry.apiKey === "string" ? entry.apiKey.trim() : "";
		const apiKeyEncrypted = apiKeyInput
			? encryptSecret(apiKeyInput)
			: prev?.apiKeyEncrypted;
		if (!apiKeyEncrypted) {
			return {
				ok: false,
				error: `${ROLE_LABELS[role]}缺少 API Key`,
			};
		}
		const temperature =
			typeof entry.temperature === "number" &&
			Number.isFinite(entry.temperature)
				? Math.min(Math.max(entry.temperature, 0), 2)
				: prev?.temperature;
		nextModels[role] = {
			provider: trimmedString(entry.provider) || inferProvider(baseUrl),
			baseUrl: baseUrl.replace(/\/+$/, ""),
			model,
			apiKeyEncrypted,
			temperature,
		};
	}

	const storageInput = input.storage;
	const nextStorage: StoredStorageConfig = { ...(existing.storage ?? {}) };
	if (storageInput) {
		if (storageInput.clearDataStore) {
			delete nextStorage.dataStoreUrlEncrypted;
		} else {
			const rawUrl =
				typeof storageInput.dataStoreUrl === "string"
					? trimUrl(storageInput.dataStoreUrl)
					: "";
			if (rawUrl) {
				try {
					const parsed = validateStorageUrlSync("data", rawUrl);
					await assertHostAllowed(parsed.hostname);
					nextStorage.dataStoreUrlEncrypted = encryptSecret(rawUrl);
				} catch (error) {
					return {
						ok: false,
						error: `data-store：${error instanceof Error ? error.message : "地址无效"}`,
					};
				}
			}
		}
		if (storageInput.clearVectorStore) {
			delete nextStorage.vectorStoreUrlEncrypted;
		} else {
			const rawUrl =
				typeof storageInput.vectorStoreUrl === "string"
					? trimUrl(storageInput.vectorStoreUrl)
					: "";
			if (rawUrl) {
				try {
					const parsed = validateStorageUrlSync("vector", rawUrl);
					await assertHostAllowed(parsed.hostname);
					nextStorage.vectorStoreUrlEncrypted = encryptSecret(rawUrl);
				} catch (error) {
					return {
						ok: false,
						error: `vector-store：${error instanceof Error ? error.message : "地址无效"}`,
					};
				}
			}
		}
	}

	const next: StoredWorkspaceConfig = {
		models: nextModels,
		storage: nextStorage,
	};
	const view = buildWorkspaceConfigView(next);
	if (!view.ready) {
		const missing = view.missingRoles
			.map((role) => ROLE_LABELS[role])
			.join("、");
		return { ok: false, error: `必要模型未配置：${missing}` };
	}
	return { ok: true, stored: next, config: input };
}

export async function testModelConfig(
	role: RagModelRole,
	config: ChatConfig,
): Promise<RagModelTestResult> {
	try {
		const parsed = validateModelUrlSync(config.baseUrl);
		await assertHostAllowed(parsed.hostname);
		if (!config.apiKey) {
			return { ok: false, message: "缺少 API Key" };
		}
		if (role === "embedding") {
			const result = await embedTexts(["ping"], config as EmbeddingConfig);
			if (!result)
				return { ok: false, message: "连接失败，请检查地址、密钥与模型名" };
			return { ok: true, message: `连接成功：${config.model}` };
		}
		if (role === "rerank") {
			const result = await rerankDocuments(config, "ping", ["ping", "pong"], 1);
			if (!result)
				return { ok: false, message: "连接失败，请检查地址、密钥与模型名" };
			return { ok: true, message: `连接成功：${config.model}` };
		}
		const result = await completeChat(
			[{ role: "user", content: "Reply with: pong" }],
			{ config, maxTokens: 16, temperature: 0 },
		);
		if (!result)
			return { ok: false, message: "连接失败，请检查地址、密钥与模型名" };
		return { ok: true, message: `连接成功：${config.model}` };
	} catch (error) {
		return {
			ok: false,
			message: error instanceof Error ? error.message : "连接失败",
		};
	}
}

function sanitizeConnectionError(error: unknown): string {
	const raw = error instanceof Error ? error.message : "未知错误";
	return raw.replace(/\b(?:postgres|postgresql|https?):\/\/\S+/gi, "<url>");
}

export async function testStorageConnection(
	kind: RagStorageKind,
	rawUrl: string,
): Promise<RagStorageTestResult> {
	const url = trimUrl(rawUrl);
	try {
		const parsed = validateStorageUrlSync(kind, url);
		await assertHostAllowed(parsed.hostname);
		if (parsed.protocol === "postgres:" || parsed.protocol === "postgresql:") {
			const { Client } = await import("pg");
			const needsSsl =
				parsed.searchParams.get("sslmode") === "require" ||
				parsed.hostname.includes("supabase") ||
				parsed.hostname.includes("neon");
			const client = new Client({
				connectionString: url,
				connectionTimeoutMillis: 8000,
				...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
			});
			try {
				await client.connect();
				await client.query("SELECT 1");
			} finally {
				await client.end().catch(() => undefined);
			}
			return { ok: true, message: "连接成功，PostgreSQL 可用" };
		}
		const response = await fetch(url, {
			method: "GET",
			redirect: "manual",
			signal: AbortSignal.timeout(8000),
		});
		if (response.status >= 500) {
			return {
				ok: false,
				message: `服务返回异常状态：${response.status}`,
			};
		}
		return {
			ok: true,
			message: `服务可达（HTTP ${response.status}）`,
		};
	} catch (error) {
		return {
			ok: false,
			message: `连接失败：${sanitizeConnectionError(error)}`,
		};
	}
}
