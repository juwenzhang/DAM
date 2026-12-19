import type { RemoteMcpConnection, RemoteToolResponse } from "./remote-types";

interface HandlerContext {
	request: Request;
}

export interface RemoteMcpHandlerOptions<
	TConnection extends RemoteMcpConnection = RemoteMcpConnection,
> {
	rateMax: number;
	rateWindowMs?: number;
	run: (
		connection: TConnection,
		tool: string,
		args: unknown,
	) => Promise<RemoteToolResponse>;
}

function jsonResponse(status: number, data: unknown): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

/** 为远程 MCP 工具端点生成统一的 POST 执行 / 限流 / 错误响应处理 */
export function createRemoteMcpHandlers<
	TConnection extends RemoteMcpConnection = RemoteMcpConnection,
>(options: RemoteMcpHandlerOptions<TConnection>) {
	const rateWindowMs = options.rateWindowMs ?? 60_000;
	const rateBuckets = new Map<string, number[]>();

	const allowRequest = (request: Request): boolean => {
		const ip =
			request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
			request.headers.get("x-real-ip") ||
			"local";
		const now = Date.now();
		const recent = (rateBuckets.get(ip) ?? []).filter(
			(timestamp) => now - timestamp < rateWindowMs,
		);
		if (recent.length >= options.rateMax) {
			rateBuckets.set(ip, recent);
			return false;
		}
		recent.push(now);
		rateBuckets.set(ip, recent);
		if (rateBuckets.size > 5000) rateBuckets.clear();
		return true;
	};

	return {
		POST: async ({ request }: HandlerContext): Promise<Response> => {
			if (!allowRequest(request)) {
				return jsonResponse(429, {
					isError: true,
					content: [{ type: "text", text: "Rate limit exceeded" }],
				});
			}
			try {
				const body = (await request.json()) as {
					connection?: unknown;
					tool?: unknown;
					arguments?: unknown;
				};
				const result = await options.run(
					body.connection as TConnection,
					body.tool as string,
					body.arguments,
				);
				return jsonResponse(200, result);
			} catch (error) {
				return jsonResponse(400, {
					isError: true,
					content: [
						{
							type: "text",
							text: error instanceof Error ? error.message : "invalid request",
						},
					],
				});
			}
		},
		GET: () =>
			new Response("Method Not Allowed", {
				status: 405,
				headers: { Allow: "POST, OPTIONS" },
			}),
		OPTIONS: () => new Response(null, { status: 204 }),
	};
}
