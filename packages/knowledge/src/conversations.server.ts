import type {
	KnowledgeCitation,
	RagConversationDetail,
	RagConversationSummary,
	RagMessageView,
} from "@dam/contracts/knowledge/knowledge";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import type {
	Prisma,
	RagConversation,
	RagMessage,
} from "@dam/server-kit/generated/prisma/client";

export function titleFromQuestion(question: string): string {
	const collapsed = question.replace(/\s+/g, " ").trim();
	if (!collapsed) return "新对话";
	return collapsed.length > 30 ? `${collapsed.slice(0, 30)}…` : collapsed;
}

export function toConversationSummary(
	row: RagConversation,
): RagConversationSummary {
	return {
		id: row.id,
		title: row.title,
		updatedAt: row.updatedAt.toISOString(),
	};
}

function parseCitations(value: unknown): KnowledgeCitation[] {
	if (!Array.isArray(value)) return [];
	return value.filter(
		(item): item is KnowledgeCitation =>
			typeof item === "object" &&
			null !== item &&
			typeof (item as { title?: unknown }).title === "string",
	);
}

export function toMessageView(row: RagMessage): RagMessageView {
	return {
		id: row.id,
		role: row.role === "user" ? "user" : "assistant",
		content: row.content,
		citations: parseCitations(row.citations),
		retrievalMode: row.retrievalMode === "hybrid" ? "hybrid" : "keyword",
		chatUsed: row.chatUsed,
		latencyMs: row.latencyMs,
		createdAt: row.createdAt.toISOString(),
	};
}

export async function createConversation(
	workspaceId: string,
	userId: string,
	title: string,
): Promise<RagConversationSummary> {
	const prisma = getPrisma();
	const row = await prisma.ragConversation.create({
		data: { workspaceId, userId, title },
	});
	return toConversationSummary(row);
}

export async function listConversations(
	workspaceId: string,
	userId: string,
): Promise<RagConversationSummary[]> {
	const prisma = getPrisma();
	const rows = await prisma.ragConversation.findMany({
		where: { workspaceId, userId },
		orderBy: { updatedAt: "desc" },
		take: 50,
	});
	return rows.map(toConversationSummary);
}

export async function findConversationById(
	conversationId: string,
): Promise<RagConversation | null> {
	const prisma = getPrisma();
	return prisma.ragConversation.findUnique({ where: { id: conversationId } });
}

export async function findConversationDetail(
	conversationId: string,
	userId: string,
): Promise<RagConversationDetail | null> {
	const prisma = getPrisma();
	const row = await prisma.ragConversation.findFirst({
		where: { id: conversationId, userId },
		include: { messages: { orderBy: { createdAt: "asc" } } },
	});
	if (!row) return null;
	return {
		conversation: toConversationSummary(row),
		messages: row.messages.map(toMessageView),
	};
}

export async function appendConversationMessage(input: {
	conversationId: string;
	role: "user" | "assistant";
	content: string;
	citations?: KnowledgeCitation[];
	retrievalMode?: string;
	chatUsed?: boolean;
	latencyMs?: number;
}): Promise<string> {
	const prisma = getPrisma();
	const message = await prisma.$transaction(async (tx) => {
		const created = await tx.ragMessage.create({
			data: {
				conversationId: input.conversationId,
				role: input.role,
				content: input.content,
				citations: (input.citations ?? []) as unknown as Prisma.InputJsonValue,
				retrievalMode: input.retrievalMode ?? "keyword",
				chatUsed: input.chatUsed ?? false,
				latencyMs: input.latencyMs ?? 0,
			},
		});
		await tx.ragConversation.update({
			where: { id: input.conversationId },
			data: { updatedAt: new Date() },
		});
		return created;
	});
	return message.id;
}

export async function deleteConversationForUser(
	conversationId: string,
	userId: string,
): Promise<boolean> {
	const prisma = getPrisma();
	const result = await prisma.ragConversation.deleteMany({
		where: { id: conversationId, userId },
	});
	return result.count > 0;
}
