/**
 * 工具集 / 知识库 RAG 跨端契约：Web Server Function、SSE 接口与后续 REST / MCP 复用。
 */

export const KNOWLEDGE_DOCUMENT_KINDS = [
	"markdown",
	"txt",
	"html",
	"pdf",
	"docx",
] as const;

export type KnowledgeDocumentKind = (typeof KNOWLEDGE_DOCUMENT_KINDS)[number];

export const KNOWLEDGE_SCOPES = ["all", "platform", "personal"] as const;

export type KnowledgeScope = (typeof KNOWLEDGE_SCOPES)[number];

/** 单次上传上限：受 Vercel 请求体限制，超过需要走对象存储直传 */
export const KNOWLEDGE_MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
export const KNOWLEDGE_MAX_QUESTION_CHARS = 2000;
export const KNOWLEDGE_DEFAULT_TOP_K = 6;

/** 工作区上限与名称长度 */
export const RAG_MAX_WORKSPACES = 10;
export const RAG_WORKSPACE_NAME_MAX = 40;
export const RAG_EVAL_MAX_CASES = 50;
export const RAG_EVAL_MAX_CASES_PER_RUN = 10;
export const RAG_EVAL_QUESTION_MAX = 400;
export const RAG_EVAL_EXPECTED_KEYWORDS_MAX = 400;
export const RAG_EVAL_EXPECTED_ANSWER_MAX = 800;
export const RAG_EVAL_TOP_K_MIN = 1;
export const RAG_EVAL_TOP_K_MAX = 12;

export type KnowledgeRetrievalMode = "hybrid" | "keyword";

export interface KnowledgeCitation {
	chunkId: string;
	documentId: string;
	title: string;
	sourceType: string;
	sourceUrl: string | null;
	headingPath: string;
	page: number | null;
	snippet: string;
}

export interface KnowledgeAskInput {
	question: string;
	scope?: KnowledgeScope;
	topK?: number;
}

export interface KnowledgeAskResult {
	answer: string;
	citations: KnowledgeCitation[];
	scope: KnowledgeScope;
	retrievalMode: KnowledgeRetrievalMode;
	chatUsed: boolean;
	latencyMs: number;
}

export type KnowledgeDocumentViewStatus = "pending" | "ready" | "failed";

export interface KnowledgeDocumentSummary {
	id: string;
	baseId: string;
	title: string;
	sourceType: string;
	fileName: string | null;
	status: KnowledgeDocumentViewStatus;
	chunkCount: number;
	errorMessage: string | null;
	createdAt: string;
	updatedAt: string;
}

export interface KnowledgeUploadInput {
	workspaceId: string;
	fileName: string;
	mimeType?: string;
	contentBase64: string;
	title?: string;
}

export interface KnowledgeUploadResult {
	ok: boolean;
	document?: KnowledgeDocumentSummary;
	error?: string;
}

export interface KnowledgeDeleteResult {
	ok: boolean;
	error?: string;
}

export interface KnowledgeReindexResult {
	ok: boolean;
	documents: number;
	chunks: number;
	error?: string;
}

// ───────────────────────── RAG 工作台：模型配置 ─────────────────────────

export const RAG_MODEL_ROLES = [
	"chat",
	"embedding",
	"rerank",
	"judge",
	"queryRewrite",
	"vision",
	"video",
	"audio",
] as const;

export type RagModelRole = (typeof RAG_MODEL_ROLES)[number];

/** 必要模型：不配置则无法使用 RAG 问答 */
export const RAG_REQUIRED_MODEL_ROLES: readonly RagModelRole[] = [
	"chat",
	"embedding",
];

export interface RagModelConfigInput {
	provider?: string;
	baseUrl: string;
	model: string;
	/** 写入时提供；留空表示保留已有密钥 */
	apiKey?: string;
	temperature?: number;
}

export interface RagStorageConfigInput {
	dataStoreUrl?: string;
	vectorStoreUrl?: string;
	graphStoreUrl?: string;
	/** 清空已保存的 data-store 地址 */
	clearDataStore?: boolean;
	/** 清空已保存的 vector-store 地址 */
	clearVectorStore?: boolean;
	/** 清空已保存的 graph-store 地址 */
	clearGraphStore?: boolean;
}

export interface RagWorkspaceConfigInput {
	models: Partial<Record<RagModelRole, RagModelConfigInput>>;
	storage?: RagStorageConfigInput;
}

export type RagModelConfigSource = "workspace" | "platform";

export interface RagModelConfigView {
	provider: string;
	baseUrl: string;
	model: string;
	configured: boolean;
	/** 生效配置来源：工作区自定义或平台环境变量兜底 */
	source: RagModelConfigSource | null;
	hasApiKey: boolean;
	apiKeyHint: string | null;
	temperature: number | null;
}

export const RAG_VECTOR_STORE_DRIVERS = [
	"pgvector",
	"qdrant",
	"milvus",
	"weaviate",
	"pinecone",
	"http",
] as const;

export type RagVectorStoreDriver = (typeof RAG_VECTOR_STORE_DRIVERS)[number];

export const RAG_GRAPH_STORE_DRIVERS = ["neo4j"] as const;

export type RagGraphStoreDriver = (typeof RAG_GRAPH_STORE_DRIVERS)[number];

export type RagDataStoreDriver = "postgres";

export interface RagStorageConfigView {
	dataStoreConfigured: boolean;
	dataStoreHost: string | null;
	dataStoreDriver: RagDataStoreDriver | null;
	vectorStoreConfigured: boolean;
	vectorStoreHost: string | null;
	vectorStoreDriver: RagVectorStoreDriver | null;
	graphStoreConfigured: boolean;
	graphStoreHost: string | null;
	graphStoreDriver: RagGraphStoreDriver | null;
	/** 存储分工与降级说明 */
	note: string;
}

export interface RagWorkspaceConfigView {
	models: Partial<Record<RagModelRole, RagModelConfigView>>;
	storage: RagStorageConfigView;
	ready: boolean;
	missingRoles: RagModelRole[];
}

export interface RagWorkspaceSummary {
	id: string;
	name: string;
	isDefault: boolean;
	createdAt: string;
	documentCount: number;
	chunkCount: number;
	config: RagWorkspaceConfigView;
}

export interface KnowledgeWorkbenchOverview {
	signedIn: boolean;
	canReindex: boolean;
	platform: { documentCount: number; chunkCount: number } | null;
	workspaces: RagWorkspaceSummary[];
	defaultWorkspaceId: string | null;
}

export interface RagWorkspaceDetail {
	workspace: RagWorkspaceSummary;
	documents: KnowledgeDocumentSummary[];
}

export interface RagWorkspaceCreateInput {
	name?: string;
}

export interface RagWorkspaceUpdateInput {
	workspaceId: string;
	name: string;
}

export interface RagWorkspaceDeleteResult {
	ok: boolean;
	error?: string;
}

export interface RagModelTestResult {
	ok: boolean;
	message: string;
}

export interface RagStorageTestResult {
	ok: boolean;
	message: string;
}

export type RagStorageKind = "data" | "vector" | "graph";

export interface RagWorkspaceRefInput {
	workspaceId: string;
}

export interface RagWorkspaceConfigUpdateInput {
	workspaceId: string;
	config: RagWorkspaceConfigInput;
}

export interface RagModelTestInput {
	workspaceId: string;
	role: RagModelRole;
	model: RagModelConfigInput;
}

export interface RagStorageTestInput {
	workspaceId: string;
	kind: RagStorageKind;
	url?: string;
}

export interface RagConversationRefInput {
	conversationId: string;
}

export interface RagConversationDeleteResult {
	ok: boolean;
}

// ───────────────────────── 会话与 SSE ─────────────────────────

export interface RagConversationSummary {
	id: string;
	title: string;
	updatedAt: string;
}

export type RagMessageRole = "user" | "assistant";

export interface RagMessageView {
	id: string;
	role: RagMessageRole;
	content: string;
	citations: KnowledgeCitation[];
	retrievalMode: KnowledgeRetrievalMode;
	chatUsed: boolean;
	latencyMs: number;
	createdAt: string;
}

export interface RagConversationDetail {
	conversation: RagConversationSummary;
	messages: RagMessageView[];
}

export interface RagChatRequest {
	workspaceId: string;
	message: string;
	conversationId?: string;
	scope?: KnowledgeScope;
}

/** SSE 事件：meta / citations / delta / done / error */
export type RagAnswerStreamEvent =
	| {
			type: "meta";
			conversationId?: string;
			retrievalMode: KnowledgeRetrievalMode;
	  }
	| { type: "citations"; citations: KnowledgeCitation[] }
	| { type: "delta"; content: string }
	| {
			type: "done";
			conversationId?: string;
			answer: string;
			citations: KnowledgeCitation[];
			retrievalMode: KnowledgeRetrievalMode;
			chatUsed: boolean;
			latencyMs: number;
	  }
	| { type: "error"; message: string };

// ───────────────────────── 黄金集评测与参数实验 ─────────────────────────

export interface RagEvalCaseInput {
	workspaceId: string;
	question: string;
	expectedKeywords?: string;
	expectedAnswer?: string;
}

export interface RagEvalCaseRefInput {
	workspaceId: string;
	caseId: string;
}

export interface RagEvalCaseView {
	id: string;
	question: string;
	expectedKeywords: string;
	expectedAnswer: string;
	createdAt: string;
}

export interface RagEvalCaseDeleteResult {
	ok: boolean;
	error?: string;
}

export interface RagEvalRunParams {
	topK: number;
	scope: KnowledgeScope;
	useRerank: boolean;
	useQueryRewrite: boolean;
}

export interface RagEvalRunInput {
	workspaceId: string;
	name?: string;
	caseIds?: string[];
	params: RagEvalRunParams;
}

export interface RagEvalCaseResult {
	caseId: string;
	question: string;
	answer: string;
	citationsCount: number;
	retrievalMode: KnowledgeRetrievalMode;
	chatUsed: boolean;
	keywordHitRate: number;
	keywordHits: string[];
	keywordMisses: string[];
	judgeScore: number | null;
	judgeReason: string | null;
	latencyMs: number;
	error: string | null;
}

export interface RagEvalRunMetrics {
	caseCount: number;
	keywordHitRate: number;
	avgJudgeScore: number | null;
	avgCitations: number;
	chatUsedRate: number;
	citationCoverageRate: number;
	avgLatencyMs: number;
	errorCount: number;
}

export interface RagEvalRunSummary {
	id: string;
	name: string;
	params: RagEvalRunParams;
	metrics: RagEvalRunMetrics;
	results: RagEvalCaseResult[];
	createdAt: string;
}

export interface RagEvalRunDeleteInput {
	workspaceId: string;
	runId: string;
}

export interface RagEvalRunDeleteResult {
	ok: boolean;
	error?: string;
}

export interface RagEvalOverview {
	cases: RagEvalCaseView[];
	runs: RagEvalRunSummary[];
	judgeConfigured: boolean;
}

// ───────────────────────── 使用沉淀分析（动态评测） ─────────────────────────

export interface RagAnalytics {
	totalQueries: number;
	chatUsedRate: number;
	noCitationCount: number;
	modeCounts: { hybrid: number; keyword: number };
	avgLatencyMs: number;
	p95LatencyMs: number;
	avgCitations: number;
	daily: Array<{ date: string; count: number }>;
	topQuestions: Array<{ question: string; count: number }>;
	recent: Array<{
		id: string;
		question: string;
		retrievalMode: string;
		chatUsed: boolean;
		citationsCount: number;
		latencyMs: number;
		createdAt: string;
	}>;
}
