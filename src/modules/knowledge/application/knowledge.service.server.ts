import type { Actor } from "@dam/contracts/auth/actor";
import {
	ActorForbiddenError,
	assertSignedInActor,
	isPrimaryOwnerActor,
	isSignedInActor,
	requireActorUserId,
} from "@dam/contracts/auth/actor";
import type {
	KnowledgeAskResult,
	KnowledgeDeleteResult,
	KnowledgeReindexResult,
	KnowledgeScope,
	KnowledgeUploadInput,
	KnowledgeUploadResult,
	KnowledgeWorkbenchOverview,
	RagAnalytics,
	RagAnswerStreamEvent,
	RagChatRequest,
	RagConversationDeleteResult,
	RagConversationDetail,
	RagConversationSummary,
	RagEvalCaseDeleteResult,
	RagEvalCaseInput,
	RagEvalCaseRefInput,
	RagEvalCaseView,
	RagEvalOverview,
	RagEvalRunDeleteInput,
	RagEvalRunDeleteResult,
	RagEvalRunInput,
	RagEvalRunParams,
	RagEvalRunSummary,
	RagModelConfigInput,
	RagModelRole,
	RagModelTestResult,
	RagStorageKind,
	RagStorageTestResult,
	RagWorkspaceConfigInput,
	RagWorkspaceConfigView,
	RagWorkspaceCreateInput,
	RagWorkspaceDeleteResult,
	RagWorkspaceDetail,
	RagWorkspaceSummary,
	RagWorkspaceUpdateInput,
} from "@dam/contracts/knowledge/knowledge";
import {
	KNOWLEDGE_MAX_QUESTION_CHARS,
	KNOWLEDGE_SCOPES,
	RAG_EVAL_EXPECTED_ANSWER_MAX,
	RAG_EVAL_EXPECTED_KEYWORDS_MAX,
	RAG_EVAL_MAX_CASES_PER_RUN,
	RAG_EVAL_QUESTION_MAX,
	RAG_EVAL_TOP_K_MAX,
	RAG_EVAL_TOP_K_MIN,
	RAG_MAX_WORKSPACES,
	RAG_MODEL_ROLES,
	RAG_WORKSPACE_NAME_MAX,
} from "@dam/contracts/knowledge/knowledge";
import { getWorkspaceAnalytics } from "@dam/knowledge/analytics.server";
import {
	answerKnowledgeQuestionStream,
	type KnowledgeHistoryMessage,
} from "@dam/knowledge/answer.server";
import {
	appendConversationMessage,
	createConversation,
	deleteConversationForUser,
	findConversationById,
	findConversationDetail,
	listConversations,
	titleFromQuestion,
} from "@dam/knowledge/conversations.server";
import { getDataStoreChunkCountsByBase } from "@dam/knowledge/data-store.server";
import {
	createEvalCase,
	createEvalRun,
	deleteEvalCase,
	deleteEvalRun,
	evaluateGoldenSet,
	listEvalCases,
	listEvalRuns,
} from "@dam/knowledge/evaluation.server";
import { ingestUploadedKnowledgeDocument } from "@dam/knowledge/personal-ingest.server";
import { reindexPlatformKnowledge } from "@dam/knowledge/platform-index.server";
import {
	removeBasesFromExternalStores,
	removeDocumentFromExternalStores,
} from "@dam/knowledge/storage-cleanup.server";
import {
	countWorkspacesByOwner,
	createWorkspaceRow,
	deleteDocumentById,
	deleteWorkspaceRow,
	ensureDefaultWorkspace,
	ensureWorkspacePrimaryDefault,
	findDocumentById,
	findOrCreateWorkspaceBase,
	findPlatformBase,
	findWorkspaceById,
	getBaseChunkCount,
	getChunkCountsByBase,
	listBaseDocuments,
	listWorkspaceBases,
	listWorkspacesByOwner,
	updateWorkspaceConfigRow,
	updateWorkspaceNameRow,
} from "@dam/knowledge/store.server";
import { toDocumentSummary } from "@dam/knowledge/views.server";
import {
	buildWorkspaceConfigView,
	decryptSecret,
	mergeWorkspaceConfig,
	parseStoredWorkspaceConfig,
	resolveWorkspaceProviders,
	storedConfigToJson,
	testModelConfig,
	testStorageConnection,
} from "@dam/knowledge/workspace-config.server";
import type { RagWorkspace } from "@dam/server-kit/generated/prisma/client";

function normalizeWorkspaceName(name: string | undefined, fallback: string) {
	const trimmed = (name ?? "").trim();
	const value = trimmed || fallback;
	if (value.length > RAG_WORKSPACE_NAME_MAX) {
		throw new Error(`工作区名称不能超过 ${RAG_WORKSPACE_NAME_MAX} 个字符`);
	}
	return value;
}

async function requireWorkspaceForActor(
	actor: Actor,
	workspaceId: string,
): Promise<{ userId: string; workspace: RagWorkspace }> {
	assertSignedInActor(actor);
	const userId = requireActorUserId(actor);
	const workspace = await findWorkspaceById(workspaceId);
	if (!workspace || workspace.ownerUserId !== userId) {
		throw new Error("工作区不存在或无权访问");
	}
	return { userId, workspace };
}

function summarizeWorkspace(
	workspace: RagWorkspace,
	documentCount: number,
	chunkCount: number,
): RagWorkspaceSummary {
	const stored = parseStoredWorkspaceConfig(workspace.config);
	return {
		id: workspace.id,
		name: workspace.name,
		isDefault: workspace.isDefault,
		createdAt: workspace.createdAt.toISOString(),
		documentCount,
		chunkCount,
		config: buildWorkspaceConfigView(stored),
	};
}

async function resolveChunkCountsForBases(
	bases: ReadonlyArray<{ id: string; workspaceId: string | null }>,
	workspaces: readonly RagWorkspace[],
): Promise<Map<string, number>> {
	const workspaceById = new Map(workspaces.map((item) => [item.id, item]));
	const platformBaseIds: string[] = [];
	const externalGroups = new Map<string, string[]>();
	for (const base of bases) {
		const workspace = base.workspaceId
			? workspaceById.get(base.workspaceId)
			: undefined;
		const dataStoreUrl = workspace
			? resolveWorkspaceProviders(parseStoredWorkspaceConfig(workspace.config))
					.storage.dataStoreUrl
			: null;
		if (dataStoreUrl) {
			const list = externalGroups.get(dataStoreUrl) ?? [];
			list.push(base.id);
			externalGroups.set(dataStoreUrl, list);
		} else {
			platformBaseIds.push(base.id);
		}
	}
	const [platformCounts, externalCounts] = await Promise.all([
		getChunkCountsByBase(platformBaseIds),
		Promise.all(
			[...externalGroups.entries()].map(async ([url, baseIds]) => {
				try {
					return await getDataStoreChunkCountsByBase(url, baseIds);
				} catch (error) {
					console.warn(
						"[knowledge] 统计 data-store 分块数失败：",
						error instanceof Error ? error.message : error,
					);
					return new Map<string, number>();
				}
			}),
		),
	]);
	const counts = new Map(platformCounts);
	for (const group of externalCounts) {
		for (const [baseId, count] of group) counts.set(baseId, count);
	}
	return counts;
}

async function buildWorkspaceSummaries(
	userId: string,
): Promise<RagWorkspaceSummary[]> {
	const [workspaces, bases] = await Promise.all([
		listWorkspacesByOwner(userId),
		listWorkspaceBases(userId),
	]);
	const chunkCounts = await resolveChunkCountsForBases(bases, workspaces);
	const basesByWorkspace = new Map<string, typeof bases>();
	for (const base of bases) {
		if (!base.workspaceId) continue;
		const list = basesByWorkspace.get(base.workspaceId) ?? [];
		list.push(base);
		basesByWorkspace.set(base.workspaceId, list);
	}
	return workspaces.map((workspace) => {
		const wsBases = basesByWorkspace.get(workspace.id) ?? [];
		const documentCount = wsBases.reduce(
			(sum, base) => sum + base.documents.length,
			0,
		);
		const chunkCount = wsBases.reduce(
			(sum, base) => sum + (chunkCounts.get(base.id) ?? 0),
			0,
		);
		return summarizeWorkspace(workspace, documentCount, chunkCount);
	});
}

export async function getKnowledgeWorkbenchOverview(
	actor: Actor,
): Promise<KnowledgeWorkbenchOverview> {
	if (!isSignedInActor(actor) || !actor.userId) {
		return {
			signedIn: false,
			canReindex: false,
			platform: null,
			workspaces: [],
			defaultWorkspaceId: null,
		};
	}
	const userId = actor.userId;
	await ensureDefaultWorkspace(userId);
	const [platformBase, workspaces] = await Promise.all([
		findPlatformBase(),
		buildWorkspaceSummaries(userId),
	]);
	let platform: KnowledgeWorkbenchOverview["platform"] = null;
	if (platformBase) {
		const [documents, chunkCount] = await Promise.all([
			listBaseDocuments(platformBase.id),
			getBaseChunkCount(platformBase.id),
		]);
		platform = { documentCount: documents.length, chunkCount };
	}
	const defaultWorkspaceId =
		workspaces.find((workspace) => workspace.isDefault)?.id ??
		workspaces[0]?.id ??
		null;
	return {
		signedIn: true,
		canReindex: isPrimaryOwnerActor(actor),
		platform,
		workspaces,
		defaultWorkspaceId,
	};
}

export async function getWorkspaceDetailForActor(
	actor: Actor,
	workspaceId: string,
): Promise<RagWorkspaceDetail> {
	const { userId, workspace } = await requireWorkspaceForActor(
		actor,
		workspaceId,
	);
	const bases = (await listWorkspaceBases(userId)).filter(
		(base) => base.workspaceId === workspaceId,
	);
	const documents = bases.flatMap((base) => base.documents);
	const chunkCounts = await resolveChunkCountsForBases(bases, [workspace]);
	const chunkCount = bases.reduce(
		(sum, base) => sum + (chunkCounts.get(base.id) ?? 0),
		0,
	);
	return {
		workspace: summarizeWorkspace(workspace, documents.length, chunkCount),
		documents: documents.map(toDocumentSummary),
	};
}

export async function createWorkspaceForActor(
	actor: Actor,
	input: RagWorkspaceCreateInput,
): Promise<RagWorkspaceSummary> {
	assertSignedInActor(actor);
	const userId = requireActorUserId(actor);
	const count = await countWorkspacesByOwner(userId);
	if (count >= RAG_MAX_WORKSPACES) {
		throw new Error(`最多创建 ${RAG_MAX_WORKSPACES} 个工作区`);
	}
	const name = normalizeWorkspaceName(input.name, `工作区 ${count + 1}`);
	const workspace = await createWorkspaceRow(userId, name);
	return summarizeWorkspace(workspace, 0, 0);
}

export async function updateWorkspaceForActor(
	actor: Actor,
	input: RagWorkspaceUpdateInput,
): Promise<RagWorkspaceSummary> {
	const { userId, workspace } = await requireWorkspaceForActor(
		actor,
		input.workspaceId,
	);
	const name = normalizeWorkspaceName(input.name, workspace.name);
	const updated = await updateWorkspaceNameRow(workspace.id, name);
	const summaries = await buildWorkspaceSummaries(userId);
	return (
		summaries.find((item) => item.id === updated.id) ??
		summarizeWorkspace(updated, 0, 0)
	);
}

export async function deleteWorkspaceForActor(
	actor: Actor,
	workspaceId: string,
): Promise<RagWorkspaceDeleteResult> {
	try {
		const { userId, workspace } = await requireWorkspaceForActor(
			actor,
			workspaceId,
		);
		const count = await countWorkspacesByOwner(userId);
		if (count <= 1) {
			return { ok: false, error: "至少保留一个工作区" };
		}
		const bases = (await listWorkspaceBases(userId)).filter(
			(base) => base.workspaceId === workspaceId,
		);
		const storage = resolveWorkspaceProviders(
			parseStoredWorkspaceConfig(workspace.config),
		).storage;
		await removeBasesFromExternalStores({
			baseIds: bases.map((base) => base.id),
			storage,
		});
		await deleteWorkspaceRow(workspaceId, userId);
		await ensureWorkspacePrimaryDefault(userId);
		return { ok: true };
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : "删除工作区失败",
		};
	}
}

export async function updateWorkspaceConfigForActor(
	actor: Actor,
	workspaceId: string,
	configInput: RagWorkspaceConfigInput,
): Promise<RagWorkspaceConfigView> {
	const { workspace } = await requireWorkspaceForActor(actor, workspaceId);
	const merged = await mergeWorkspaceConfig(workspace.config, configInput);
	if (!merged.ok) throw new Error(merged.error);
	const json = storedConfigToJson(merged.stored);
	await updateWorkspaceConfigRow(
		workspaceId,
		json as unknown as Parameters<typeof updateWorkspaceConfigRow>[1],
	);
	return buildWorkspaceConfigView(merged.stored);
}

export async function testWorkspaceModelForActor(
	actor: Actor,
	workspaceId: string,
	role: RagModelRole,
	modelInput: RagModelConfigInput,
): Promise<RagModelTestResult> {
	if (!RAG_MODEL_ROLES.includes(role)) {
		return { ok: false, message: "不支持的模型角色" };
	}
	const { workspace } = await requireWorkspaceForActor(actor, workspaceId);
	const stored = parseStoredWorkspaceConfig(workspace.config);
	const existing = stored.models?.[role];
	const baseUrl = (modelInput.baseUrl ?? "").trim();
	const model = (modelInput.model ?? "").trim();
	const resolved = resolveWorkspaceProviders(stored)[role];
	const matchesResolved =
		Boolean(resolved) &&
		resolved?.config.baseUrl.replace(/\/+$/, "") ===
			baseUrl.replace(/\/+$/, "") &&
		resolved?.config.model === model;
	const apiKey =
		(modelInput.apiKey ?? "").trim() ||
		decryptSecret(existing?.apiKeyEncrypted) ||
		(matchesResolved ? (resolved?.config.apiKey ?? "") : "");
	return testModelConfig(role, {
		apiKey,
		baseUrl,
		model,
		temperature: modelInput.temperature,
	});
}

export async function testWorkspaceStorageForActor(
	actor: Actor,
	workspaceId: string,
	kind: RagStorageKind,
	urlInput?: string,
): Promise<RagStorageTestResult> {
	const { workspace } = await requireWorkspaceForActor(actor, workspaceId);
	const stored = parseStoredWorkspaceConfig(workspace.config);
	const storedUrl =
		kind === "data"
			? decryptSecret(stored.storage?.dataStoreUrlEncrypted)
			: kind === "vector"
				? decryptSecret(stored.storage?.vectorStoreUrlEncrypted)
				: decryptSecret(stored.storage?.graphStoreUrlEncrypted);
	const url = (urlInput ?? "").trim() || storedUrl || "";
	if (!url) return { ok: false, message: "缺少存储地址" };
	return testStorageConnection(kind, url);
}

export async function uploadKnowledgeDocumentForActor(
	actor: Actor,
	input: KnowledgeUploadInput,
): Promise<KnowledgeUploadResult> {
	const { userId, workspace } = await requireWorkspaceForActor(
		actor,
		input.workspaceId,
	);
	const stored = parseStoredWorkspaceConfig(workspace.config);
	return ingestUploadedKnowledgeDocument({
		...input,
		workspaceId: workspace.id,
		userId,
		storedConfig: stored,
	});
}

export async function deleteKnowledgeDocumentForActor(
	actor: Actor,
	documentId: string,
): Promise<KnowledgeDeleteResult> {
	assertSignedInActor(actor);
	const userId = requireActorUserId(actor);
	const document = await findDocumentById(documentId);
	if (!document) return { ok: false, error: "文档不存在" };
	if (
		document.base.scope !== "PERSONAL" ||
		document.base.ownerUserId !== userId ||
		!document.base.workspaceId
	) {
		return { ok: false, error: "无权删除该文档" };
	}
	const workspace = await findWorkspaceById(document.base.workspaceId);
	await deleteDocumentById(documentId);
	if (workspace) {
		const storage = resolveWorkspaceProviders(
			parseStoredWorkspaceConfig(workspace.config),
		).storage;
		await removeDocumentFromExternalStores({ documentId, storage });
	}
	return { ok: true };
}

export async function listConversationsForActor(
	actor: Actor,
	workspaceId: string,
): Promise<RagConversationSummary[]> {
	const { userId } = await requireWorkspaceForActor(actor, workspaceId);
	return listConversations(workspaceId, userId);
}

export async function getConversationForActor(
	actor: Actor,
	conversationId: string,
): Promise<RagConversationDetail | null> {
	assertSignedInActor(actor);
	const userId = requireActorUserId(actor);
	return findConversationDetail(conversationId, userId);
}

export async function deleteConversationForActor(
	actor: Actor,
	conversationId: string,
): Promise<RagConversationDeleteResult> {
	assertSignedInActor(actor);
	const userId = requireActorUserId(actor);
	const ok = await deleteConversationForUser(conversationId, userId);
	return { ok };
}

export async function getWorkspaceAnalyticsForActor(
	actor: Actor,
	workspaceId: string,
): Promise<RagAnalytics> {
	await requireWorkspaceForActor(actor, workspaceId);
	return getWorkspaceAnalytics(workspaceId);
}

function normalizeEvalParams(input: RagEvalRunParams): RagEvalRunParams {
	const topK = Number(input.topK);
	if (
		!Number.isFinite(topK) ||
		topK < RAG_EVAL_TOP_K_MIN ||
		topK > RAG_EVAL_TOP_K_MAX
	) {
		throw new Error(
			`topK 必须在 ${RAG_EVAL_TOP_K_MIN} - ${RAG_EVAL_TOP_K_MAX} 之间`,
		);
	}
	const scope: KnowledgeScope = KNOWLEDGE_SCOPES.includes(
		input.scope as KnowledgeScope,
	)
		? (input.scope as KnowledgeScope)
		: "all";
	return {
		topK: Math.round(topK),
		scope,
		useRerank: input.useRerank === true,
		useQueryRewrite: input.useQueryRewrite === true,
	};
}

export async function getRagEvalOverviewForActor(
	actor: Actor,
	workspaceId: string,
): Promise<RagEvalOverview> {
	const { workspace } = await requireWorkspaceForActor(actor, workspaceId);
	const providers = resolveWorkspaceProviders(
		parseStoredWorkspaceConfig(workspace.config),
	);
	const [cases, runs] = await Promise.all([
		listEvalCases(workspace.id),
		listEvalRuns(workspace.id),
	]);
	return { cases, runs, judgeConfigured: Boolean(providers.judge) };
}

export async function createRagEvalCaseForActor(
	actor: Actor,
	input: RagEvalCaseInput,
): Promise<RagEvalCaseView> {
	const { workspace } = await requireWorkspaceForActor(
		actor,
		input.workspaceId,
	);
	const question = input.question?.trim() ?? "";
	if (!question) throw new Error("评测问题不能为空");
	if (question.length > RAG_EVAL_QUESTION_MAX) {
		throw new Error(`评测问题不能超过 ${RAG_EVAL_QUESTION_MAX} 个字符`);
	}
	const expectedKeywords = input.expectedKeywords?.trim() ?? "";
	if (expectedKeywords.length > RAG_EVAL_EXPECTED_KEYWORDS_MAX) {
		throw new Error(
			`期望关键词不能超过 ${RAG_EVAL_EXPECTED_KEYWORDS_MAX} 个字符`,
		);
	}
	const expectedAnswer = input.expectedAnswer?.trim() ?? "";
	if (expectedAnswer.length > RAG_EVAL_EXPECTED_ANSWER_MAX) {
		throw new Error(`参考答案不能超过 ${RAG_EVAL_EXPECTED_ANSWER_MAX} 个字符`);
	}
	return createEvalCase(workspace.id, {
		question,
		expectedKeywords,
		expectedAnswer,
	});
}

export async function deleteRagEvalCaseForActor(
	actor: Actor,
	input: RagEvalCaseRefInput,
): Promise<RagEvalCaseDeleteResult> {
	const { workspace } = await requireWorkspaceForActor(
		actor,
		input.workspaceId,
	);
	const ok = await deleteEvalCase(workspace.id, input.caseId);
	return ok ? { ok: true } : { ok: false, error: "评测用例不存在" };
}

export async function runRagEvalForActor(
	actor: Actor,
	input: RagEvalRunInput,
): Promise<RagEvalRunSummary> {
	const { userId, workspace } = await requireWorkspaceForActor(
		actor,
		input.workspaceId,
	);
	const stored = parseStoredWorkspaceConfig(workspace.config);
	const providers = resolveWorkspaceProviders(stored);
	if (!providers.chat || !providers.embedding) {
		throw new Error(
			"必要模型尚未配置完整，请先在配置页完成对话模型与向量模型配置",
		);
	}
	const params = normalizeEvalParams(input.params);
	const allCases = await listEvalCases(workspace.id);
	const caseIdSet =
		input.caseIds && input.caseIds.length > 0 ? new Set(input.caseIds) : null;
	const cases = caseIdSet
		? allCases.filter((item) => caseIdSet.has(item.id))
		: allCases;
	if (cases.length === 0) {
		throw new Error("请先在黄金集中添加评测用例");
	}
	if (cases.length > RAG_EVAL_MAX_CASES_PER_RUN) {
		throw new Error(
			`单次评测最多选择 ${RAG_EVAL_MAX_CASES_PER_RUN} 条用例，请减少选择数量`,
		);
	}

	const platformBase = await findPlatformBase();
	const workspaceBase =
		params.scope === "platform"
			? null
			: await findOrCreateWorkspaceBase(workspace.id, userId);
	const baseIds: string[] = [];
	if (params.scope !== "personal" && platformBase) {
		baseIds.push(platformBase.id);
	}
	if (params.scope !== "platform" && workspaceBase) {
		baseIds.push(workspaceBase.id);
	}

	const { metrics, results } = await evaluateGoldenSet({
		cases,
		params,
		baseIds,
		workspaceBaseIds: workspaceBase ? [workspaceBase.id] : [],
		providers,
	});
	const rawName = input.name?.trim() ?? "";
	const name =
		rawName ||
		`评测 ${new Date().toISOString().slice(0, 16).replace("T", " ")}`;
	return createEvalRun(workspace.id, {
		name: name.slice(0, 60),
		params,
		metrics,
		results,
	});
}

export async function deleteRagEvalRunForActor(
	actor: Actor,
	input: RagEvalRunDeleteInput,
): Promise<RagEvalRunDeleteResult> {
	const { workspace } = await requireWorkspaceForActor(
		actor,
		input.workspaceId,
	);
	const ok = await deleteEvalRun(workspace.id, input.runId);
	return ok ? { ok: true } : { ok: false, error: "评测记录不存在" };
}

export interface RagChatStreamHandlers {
	onEvent: (event: RagAnswerStreamEvent) => void | Promise<void>;
	signal?: AbortSignal;
}

export async function streamRagChat(
	actor: Actor,
	input: RagChatRequest,
	handlers: RagChatStreamHandlers,
): Promise<KnowledgeAskResult> {
	assertSignedInActor(actor);
	const userId = requireActorUserId(actor);
	const message = input.message?.trim() ?? "";
	if (!message) throw new Error("问题不能为空");
	if (message.length > KNOWLEDGE_MAX_QUESTION_CHARS) {
		throw new Error(`问题不能超过 ${KNOWLEDGE_MAX_QUESTION_CHARS} 个字符`);
	}
	const { workspace } = await requireWorkspaceForActor(
		actor,
		input.workspaceId,
	);
	const stored = parseStoredWorkspaceConfig(workspace.config);
	const providers = resolveWorkspaceProviders(stored);
	if (!providers.chat || !providers.embedding) {
		throw new Error(
			"必要模型尚未配置完整，请先在配置页完成对话模型与向量模型配置",
		);
	}
	const scope: KnowledgeScope = KNOWLEDGE_SCOPES.includes(
		input.scope as KnowledgeScope,
	)
		? (input.scope as KnowledgeScope)
		: "all";

	let conversationId = input.conversationId?.trim() || "";
	let history: KnowledgeHistoryMessage[] = [];
	if (conversationId) {
		const existing = await findConversationById(conversationId);
		if (
			existing &&
			existing.userId === userId &&
			existing.workspaceId === workspace.id
		) {
			const detail = await findConversationDetail(conversationId, userId);
			history =
				detail?.messages.map((item) => ({
					role: item.role,
					content: item.content,
				})) ?? [];
		} else {
			conversationId = "";
		}
	}
	if (!conversationId) {
		const created = await createConversation(
			workspace.id,
			userId,
			titleFromQuestion(message),
		);
		conversationId = created.id;
	}

	await appendConversationMessage({
		conversationId,
		role: "user",
		content: message,
	});

	const platformBase = await findPlatformBase();
	const workspaceBase =
		scope === "platform"
			? null
			: await findOrCreateWorkspaceBase(workspace.id, userId);
	const baseIds: string[] = [];
	if (scope !== "personal" && platformBase) baseIds.push(platformBase.id);
	if (scope !== "platform" && workspaceBase) baseIds.push(workspaceBase.id);

	const result = await answerKnowledgeQuestionStream({
		question: message,
		baseIds,
		workspaceBaseIds: workspaceBase ? [workspaceBase.id] : [],
		userId,
		workspaceId: workspace.id,
		conversationId,
		scope,
		providers,
		history,
		onEvent: handlers.onEvent,
		signal: handlers.signal,
	});

	await appendConversationMessage({
		conversationId,
		role: "assistant",
		content: result.answer,
		citations: result.citations,
		retrievalMode: result.retrievalMode,
		chatUsed: result.chatUsed,
		latencyMs: result.latencyMs,
	});

	return result;
}

export async function reindexPlatformKnowledgeForActor(
	actor: Actor,
): Promise<KnowledgeReindexResult> {
	if (!isPrimaryOwnerActor(actor)) {
		throw new ActorForbiddenError("仅站点主所有者可重建平台知识库索引");
	}
	try {
		const result = await reindexPlatformKnowledge();
		return { ok: true, documents: result.documents, chunks: result.chunks };
	} catch (error) {
		return {
			ok: false,
			documents: 0,
			chunks: 0,
			error: error instanceof Error ? error.message : "重建索引失败",
		};
	}
}
