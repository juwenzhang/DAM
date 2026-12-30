import type {
	KnowledgeDeleteResult,
	KnowledgeReindexResult,
	KnowledgeUploadInput,
	KnowledgeUploadResult,
	KnowledgeWorkbenchOverview,
	RagAnalytics,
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
	KNOWLEDGE_DEFAULT_TOP_K,
	KNOWLEDGE_SCOPES,
	RAG_MODEL_ROLES,
} from "@dam/contracts/knowledge/knowledge";
import { createServerFn } from "@tanstack/react-start";

function asRecord(value: unknown): Record<string, unknown> {
	return typeof value === "object" && value !== null
		? (value as Record<string, unknown>)
		: {};
}

function requireString(value: unknown, message: string): string {
	if (typeof value !== "string" || !value.trim()) throw new Error(message);
	return value.trim();
}

function optionalString(value: unknown): string | undefined {
	return typeof value === "string" ? value : undefined;
}

function parseModelInput(value: unknown): RagModelConfigInput {
	const payload = asRecord(value);
	const temperature =
		typeof payload.temperature === "number" &&
		Number.isFinite(payload.temperature)
			? payload.temperature
			: undefined;
	return {
		provider: optionalString(payload.provider),
		baseUrl: optionalString(payload.baseUrl) ?? "",
		model: optionalString(payload.model) ?? "",
		apiKey: optionalString(payload.apiKey),
		temperature,
	};
}

function parseConfigInput(value: unknown): RagWorkspaceConfigInput {
	const payload = asRecord(value);
	const rawModels = asRecord(payload.models);
	const models: Partial<Record<RagModelRole, RagModelConfigInput>> = {};
	for (const role of RAG_MODEL_ROLES) {
		if (!(role in rawModels)) continue;
		models[role] = parseModelInput(rawModels[role]);
	}
	const rawStorage = asRecord(payload.storage);
	const storage =
		Object.keys(rawStorage).length > 0
			? {
					dataStoreUrl: optionalString(rawStorage.dataStoreUrl),
					vectorStoreUrl: optionalString(rawStorage.vectorStoreUrl),
					graphStoreUrl: optionalString(rawStorage.graphStoreUrl),
					clearDataStore: rawStorage.clearDataStore === true,
					clearVectorStore: rawStorage.clearVectorStore === true,
					clearGraphStore: rawStorage.clearGraphStore === true,
				}
			: undefined;
	return { models, storage };
}

export const getKnowledgeWorkbenchOverviewFn = createServerFn({
	method: "GET",
}).handler(async (): Promise<KnowledgeWorkbenchOverview> => {
	const { getRequestActor } = await import(
		"#/modules/auth/application/actor.service.server"
	);
	const { getKnowledgeWorkbenchOverview } = await import(
		"#/modules/knowledge/application/knowledge.service.server"
	);
	const actor = await getRequestActor();
	return getKnowledgeWorkbenchOverview(actor);
});

export const getWorkspaceDetailFn = createServerFn({ method: "POST" })
	.validator((data: unknown): { workspaceId: string } => {
		const payload = asRecord(data);
		return { workspaceId: requireString(payload.workspaceId, "缺少工作区 ID") };
	})
	.handler(async (ctx): Promise<RagWorkspaceDetail> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { getWorkspaceDetailForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return getWorkspaceDetailForActor(actor, ctx.data.workspaceId);
	});

export const createWorkspaceFn = createServerFn({ method: "POST" })
	.validator((data: unknown): RagWorkspaceCreateInput => {
		const payload = asRecord(data);
		return { name: optionalString(payload.name) };
	})
	.handler(async (ctx): Promise<RagWorkspaceSummary> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { createWorkspaceForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return createWorkspaceForActor(actor, ctx.data);
	});

export const updateWorkspaceFn = createServerFn({ method: "POST" })
	.validator((data: unknown): RagWorkspaceUpdateInput => {
		const payload = asRecord(data);
		return {
			workspaceId: requireString(payload.workspaceId, "缺少工作区 ID"),
			name: requireString(payload.name, "工作区名称不能为空"),
		};
	})
	.handler(async (ctx): Promise<RagWorkspaceSummary> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { updateWorkspaceForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return updateWorkspaceForActor(actor, ctx.data);
	});

export const deleteWorkspaceFn = createServerFn({ method: "POST" })
	.validator((data: unknown): { workspaceId: string } => {
		const payload = asRecord(data);
		return { workspaceId: requireString(payload.workspaceId, "缺少工作区 ID") };
	})
	.handler(async (ctx): Promise<RagWorkspaceDeleteResult> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { deleteWorkspaceForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return deleteWorkspaceForActor(actor, ctx.data.workspaceId);
	});

export const updateWorkspaceConfigFn = createServerFn({ method: "POST" })
	.validator(
		(
			data: unknown,
		): { workspaceId: string; config: RagWorkspaceConfigInput } => {
			const payload = asRecord(data);
			return {
				workspaceId: requireString(payload.workspaceId, "缺少工作区 ID"),
				config: parseConfigInput(payload.config),
			};
		},
	)
	.handler(async (ctx): Promise<RagWorkspaceConfigView> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { updateWorkspaceConfigForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return updateWorkspaceConfigForActor(
			actor,
			ctx.data.workspaceId,
			ctx.data.config,
		);
	});

export const testWorkspaceModelFn = createServerFn({ method: "POST" })
	.validator(
		(
			data: unknown,
		): {
			workspaceId: string;
			role: RagModelRole;
			model: RagModelConfigInput;
		} => {
			const payload = asRecord(data);
			const role = payload.role;
			if (
				typeof role !== "string" ||
				!RAG_MODEL_ROLES.includes(role as RagModelRole)
			) {
				throw new Error("不支持的模型角色");
			}
			return {
				workspaceId: requireString(payload.workspaceId, "缺少工作区 ID"),
				role: role as RagModelRole,
				model: parseModelInput(payload.model),
			};
		},
	)
	.handler(async (ctx): Promise<RagModelTestResult> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { testWorkspaceModelForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return testWorkspaceModelForActor(
			actor,
			ctx.data.workspaceId,
			ctx.data.role,
			ctx.data.model,
		);
	});

export const testWorkspaceStorageFn = createServerFn({ method: "POST" })
	.validator(
		(
			data: unknown,
		): { workspaceId: string; kind: RagStorageKind; url?: string } => {
			const payload = asRecord(data);
			if (payload.kind !== "data" && payload.kind !== "vector") {
				throw new Error("不支持的存储类型");
			}
			return {
				workspaceId: requireString(payload.workspaceId, "缺少工作区 ID"),
				kind: payload.kind,
				url: optionalString(payload.url),
			};
		},
	)
	.handler(async (ctx): Promise<RagStorageTestResult> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { testWorkspaceStorageForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return testWorkspaceStorageForActor(
			actor,
			ctx.data.workspaceId,
			ctx.data.kind,
			ctx.data.url,
		);
	});

export const uploadKnowledgeDocumentFn = createServerFn({ method: "POST" })
	.validator((data: unknown): KnowledgeUploadInput => {
		const payload = asRecord(data);
		if (typeof payload.fileName !== "string" || !payload.fileName.trim()) {
			throw new Error("缺少文件名");
		}
		if (typeof payload.contentBase64 !== "string" || !payload.contentBase64) {
			throw new Error("缺少文件内容");
		}
		return {
			workspaceId: requireString(payload.workspaceId, "缺少工作区 ID"),
			fileName: payload.fileName,
			contentBase64: payload.contentBase64,
			mimeType:
				typeof payload.mimeType === "string" ? payload.mimeType : undefined,
			title: typeof payload.title === "string" ? payload.title : undefined,
		};
	})
	.handler(async (ctx): Promise<KnowledgeUploadResult> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { uploadKnowledgeDocumentForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return uploadKnowledgeDocumentForActor(actor, ctx.data);
	});

export const deleteKnowledgeDocumentFn = createServerFn({ method: "POST" })
	.validator((data: unknown): { documentId: string } => {
		const payload = asRecord(data);
		if (typeof payload.documentId !== "string" || !payload.documentId.trim()) {
			throw new Error("文档 ID 无效");
		}
		return { documentId: payload.documentId.trim() };
	})
	.handler(async (ctx): Promise<KnowledgeDeleteResult> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { deleteKnowledgeDocumentForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return deleteKnowledgeDocumentForActor(actor, ctx.data.documentId);
	});

export const reindexPlatformKnowledgeFn = createServerFn({
	method: "POST",
}).handler(async (): Promise<KnowledgeReindexResult> => {
	const { getRequestActor } = await import(
		"#/modules/auth/application/actor.service.server"
	);
	const { reindexPlatformKnowledgeForActor } = await import(
		"#/modules/knowledge/application/knowledge.service.server"
	);
	const actor = await getRequestActor();
	return reindexPlatformKnowledgeForActor(actor);
});

export const listConversationsFn = createServerFn({ method: "POST" })
	.validator((data: unknown): { workspaceId: string } => {
		const payload = asRecord(data);
		return { workspaceId: requireString(payload.workspaceId, "缺少工作区 ID") };
	})
	.handler(async (ctx): Promise<RagConversationSummary[]> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { listConversationsForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return listConversationsForActor(actor, ctx.data.workspaceId);
	});

export const getConversationFn = createServerFn({ method: "POST" })
	.validator((data: unknown): { conversationId: string } => {
		const payload = asRecord(data);
		return {
			conversationId: requireString(payload.conversationId, "缺少会话 ID"),
		};
	})
	.handler(async (ctx): Promise<RagConversationDetail | null> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { getConversationForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return getConversationForActor(actor, ctx.data.conversationId);
	});

export const deleteConversationFn = createServerFn({ method: "POST" })
	.validator((data: unknown): { conversationId: string } => {
		const payload = asRecord(data);
		return {
			conversationId: requireString(payload.conversationId, "缺少会话 ID"),
		};
	})
	.handler(async (ctx): Promise<RagConversationDeleteResult> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { deleteConversationForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return deleteConversationForActor(actor, ctx.data.conversationId);
	});

export const getWorkspaceAnalyticsFn = createServerFn({ method: "POST" })
	.validator((data: unknown): { workspaceId: string } => {
		const payload = asRecord(data);
		return { workspaceId: requireString(payload.workspaceId, "缺少工作区 ID") };
	})
	.handler(async (ctx): Promise<RagAnalytics> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { getWorkspaceAnalyticsForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return getWorkspaceAnalyticsForActor(actor, ctx.data.workspaceId);
	});

function parseEvalParams(value: unknown): RagEvalRunParams {
	const payload = asRecord(value);
	const rawTopK = payload.topK;
	const topK =
		typeof rawTopK === "number" && Number.isFinite(rawTopK)
			? Math.round(rawTopK)
			: KNOWLEDGE_DEFAULT_TOP_K;
	const scope =
		typeof payload.scope === "string" &&
		KNOWLEDGE_SCOPES.includes(
			payload.scope as (typeof KNOWLEDGE_SCOPES)[number],
		)
			? (payload.scope as RagEvalRunParams["scope"])
			: "all";
	return {
		topK,
		scope,
		useRerank: payload.useRerank === true,
		useQueryRewrite: payload.useQueryRewrite === true,
	};
}

function parseEvalCaseInput(data: unknown): RagEvalCaseInput {
	const payload = asRecord(data);
	return {
		workspaceId: requireString(payload.workspaceId, "缺少工作区 ID"),
		question: requireString(payload.question, "评测问题不能为空"),
		expectedKeywords: optionalString(payload.expectedKeywords),
		expectedAnswer: optionalString(payload.expectedAnswer),
	};
}

export const getRagEvalOverviewFn = createServerFn({ method: "POST" })
	.validator((data: unknown): { workspaceId: string } => {
		const payload = asRecord(data);
		return { workspaceId: requireString(payload.workspaceId, "缺少工作区 ID") };
	})
	.handler(async (ctx): Promise<RagEvalOverview> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { getRagEvalOverviewForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return getRagEvalOverviewForActor(actor, ctx.data.workspaceId);
	});

export const createRagEvalCaseFn = createServerFn({ method: "POST" })
	.validator((data: unknown): RagEvalCaseInput => parseEvalCaseInput(data))
	.handler(async (ctx): Promise<RagEvalCaseView> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { createRagEvalCaseForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return createRagEvalCaseForActor(actor, ctx.data);
	});

export const deleteRagEvalCaseFn = createServerFn({ method: "POST" })
	.validator((data: unknown): RagEvalCaseRefInput => {
		const payload = asRecord(data);
		return {
			workspaceId: requireString(payload.workspaceId, "缺少工作区 ID"),
			caseId: requireString(payload.caseId, "缺少用例 ID"),
		};
	})
	.handler(async (ctx): Promise<RagEvalCaseDeleteResult> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { deleteRagEvalCaseForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return deleteRagEvalCaseForActor(actor, ctx.data);
	});

export const runRagEvalFn = createServerFn({ method: "POST" })
	.validator((data: unknown): RagEvalRunInput => {
		const payload = asRecord(data);
		const caseIds = Array.isArray(payload.caseIds)
			? payload.caseIds.filter(
					(item): item is string =>
						typeof item === "string" && item.trim() !== "",
				)
			: undefined;
		return {
			workspaceId: requireString(payload.workspaceId, "缺少工作区 ID"),
			name: optionalString(payload.name),
			caseIds,
			params: parseEvalParams(payload.params),
		};
	})
	.handler(async (ctx): Promise<RagEvalRunSummary> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { runRagEvalForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return runRagEvalForActor(actor, ctx.data);
	});

export const deleteRagEvalRunFn = createServerFn({ method: "POST" })
	.validator((data: unknown): RagEvalRunDeleteInput => {
		const payload = asRecord(data);
		return {
			workspaceId: requireString(payload.workspaceId, "缺少工作区 ID"),
			runId: requireString(payload.runId, "缺少评测记录 ID"),
		};
	})
	.handler(async (ctx): Promise<RagEvalRunDeleteResult> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { deleteRagEvalRunForActor } = await import(
			"#/modules/knowledge/application/knowledge.service.server"
		);
		const actor = await getRequestActor();
		return deleteRagEvalRunForActor(actor, ctx.data);
	});
