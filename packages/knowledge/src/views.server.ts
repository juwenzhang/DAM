import type { KnowledgeDocumentSummary } from "@dam/contracts/knowledge/knowledge";
import type { KnowledgeDocument } from "@dam/server-kit/generated/prisma/client";

function normalizeStatus(
	status: KnowledgeDocument["status"],
): KnowledgeDocumentSummary["status"] {
	switch (status) {
		case "READY":
			return "ready";
		case "FAILED":
			return "failed";
		default:
			return "pending";
	}
}

export function toDocumentSummary(
	row: KnowledgeDocument,
): KnowledgeDocumentSummary {
	return {
		id: row.id,
		baseId: row.baseId,
		title: row.title,
		sourceType: row.sourceType,
		fileName: row.fileName,
		status: normalizeStatus(row.status),
		chunkCount: row.chunkCount,
		errorMessage: row.errorMessage,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}
