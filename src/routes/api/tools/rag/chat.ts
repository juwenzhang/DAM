import { isSignedInActor } from "@dam/contracts/auth/actor";
import type {
	RagAnswerStreamEvent,
	RagChatRequest,
} from "@dam/contracts/knowledge/knowledge";
import { createFileRoute } from "@tanstack/react-router";

function jsonError(status: number, message: string): Response {
	return new Response(JSON.stringify({ error: message }), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}

function parseChatRequest(body: unknown): RagChatRequest | null {
	if (typeof body !== "object" || body === null) return null;
	const payload = body as Record<string, unknown>;
	if (typeof payload.workspaceId !== "string" || !payload.workspaceId.trim()) {
		return null;
	}
	if (typeof payload.message !== "string" || !payload.message.trim()) {
		return null;
	}
	const scope =
		payload.scope === "all" ||
		payload.scope === "platform" ||
		payload.scope === "personal"
			? payload.scope
			: undefined;
	return {
		workspaceId: payload.workspaceId.trim(),
		message: payload.message,
		conversationId:
			typeof payload.conversationId === "string" &&
			payload.conversationId.trim()
				? payload.conversationId.trim()
				: undefined,
		scope,
	};
}

async function handleChatRequest(request: Request): Promise<Response> {
	const { getRequestActor } = await import(
		"#/modules/auth/application/actor.service.server"
	);
	const { streamRagChat } = await import(
		"#/modules/knowledge/application/knowledge.service.server"
	);
	const actor = await getRequestActor();
	if (!isSignedInActor(actor)) {
		return jsonError(401, "请先登录");
	}

	let body: unknown;
	try {
		body = await request.json();
	} catch {
		return jsonError(400, "请求体不是合法 JSON");
	}
	const input = parseChatRequest(body);
	if (!input) return jsonError(400, "缺少工作区或问题");

	const encoder = new TextEncoder();
	const stream = new ReadableStream<Uint8Array>({
		start: async (controller) => {
			let closed = false;
			const send = (event: RagAnswerStreamEvent) => {
				if (closed) return;
				controller.enqueue(
					encoder.encode(`data: ${JSON.stringify(event)}\n\n`),
				);
			};
			const finish = () => {
				if (closed) return;
				closed = true;
				try {
					controller.enqueue(encoder.encode(": done\n\n"));
					controller.close();
				} catch {
					// 流已关闭
				}
			};
			request.signal.addEventListener("abort", finish);
			try {
				await streamRagChat(actor, input, {
					onEvent: send,
					signal: request.signal,
				});
			} catch (error) {
				if (!request.signal.aborted) {
					send({
						type: "error",
						message: error instanceof Error ? error.message : "问答请求失败",
					});
				}
			} finally {
				request.signal.removeEventListener("abort", finish);
				finish();
			}
		},
		cancel() {
			// 客户端断开时 request.signal 会中止上游生成
		},
	});

	return new Response(stream, {
		status: 200,
		headers: {
			"Content-Type": "text/event-stream; charset=utf-8",
			"Cache-Control": "no-cache, no-transform",
			Connection: "keep-alive",
			"X-Accel-Buffering": "no",
		},
	});
}

export const Route = createFileRoute("/api/tools/rag/chat")({
	server: {
		handlers: {
			POST: ({ request }) => handleChatRequest(request),
		},
	},
});
