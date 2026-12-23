import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { createMemoryRateLimiter } from "#/server/mcp/rate-limit.server";
import { handleStatelessMcpRequest } from "#/server/mcp/streamable-http.server";

export function jsonRpcError(
	status: number,
	code: number,
	message: string,
	extraHeaders: Record<string, string> = {},
): Response {
	return new Response(
		JSON.stringify({
			jsonrpc: "2.0",
			id: null,
			error: { code, message },
		}),
		{
			status,
			headers: { "Content-Type": "application/json", ...extraHeaders },
		},
	);
}

export function mcpMethodNotAllowed(allow = "POST, OPTIONS"): Response {
	return jsonRpcError(
		405,
		-32000,
		"Only POST is supported (stateless Streamable HTTP JSON mode).",
		{ Allow: allow },
	);
}

export function mcpPreflight(allowedHeaders: readonly string[]): Response {
	return new Response(null, {
		status: 204,
		headers: {
			"Access-Control-Allow-Origin": "*",
			"Access-Control-Allow-Methods": "POST, OPTIONS",
			"Access-Control-Allow-Headers": allowedHeaders.join(", "),
		},
	});
}

/** 读取 MCP 访问令牌：优先 Authorization: Bearer，兼容自定义 Token 请求头 */
export function getBearerToken(
	request: Request,
	fallbackHeader = "x-mcp-token",
): string | null {
	const authorization = request.headers.get("authorization");
	if (authorization) {
		const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
		const token = match?.[1]?.trim();
		if (token) return token;
	}
	return request.headers.get(fallbackHeader)?.trim() || null;
}

export interface StatelessMcpAuthContext<TContext> {
	context: TContext;
	/** 为后续 MCP 处理建立请求级上下文（例如 AsyncLocalStorage） */
	run?: <T>(fn: () => Promise<T>) => Promise<T>;
}

export type StatelessMcpAuthResult<TContext> =
	| ({ ok: true } & StatelessMcpAuthContext<TContext>)
	| { ok: false; response: Response };

export interface StatelessMcpHandlerOptions<TContext> {
	/** 每 IP 每个窗口允许的请求数 */
	rateMax: number;
	rateWindowMs?: number;
	/** CORS 预检允许的请求头 */
	allowedHeaders: readonly string[];
	/** 入口鉴权；失败时直接返回 Response（401 / 自定义错误） */
	authenticate: (
		request: Request,
	) =>
		| Promise<StatelessMcpAuthResult<TContext>>
		| StatelessMcpAuthResult<TContext>;
	/** 每次请求创建独立无状态 McpServer */
	createServer: (context: TContext) => McpServer | Promise<McpServer>;
	onError?: (error: unknown) => void;
}

/**
 * 无状态 Streamable HTTP MCP 端点通用处理：
 * 限流 → 鉴权 → 创建 server → 请求级上下文 → 单次协议处理。
 */
export function createStatelessMcpHandlers<TContext>(
	options: StatelessMcpHandlerOptions<TContext>,
) {
	const allowRequest = createMemoryRateLimiter({
		windowMs: options.rateWindowMs ?? 60_000,
		max: options.rateMax,
	});

	const handleRequest = async (request: Request): Promise<Response> => {
		if (!allowRequest(request)) {
			return jsonRpcError(429, -32000, "Rate limit exceeded");
		}

		const auth = await options.authenticate(request);
		if (!auth.ok) return auth.response;

		const server = await options.createServer(auth.context);
		if (auth.run) {
			return auth.run(() => handleStatelessMcpRequest(request, server));
		}
		return handleStatelessMcpRequest(request, server);
	};

	return {
		POST: async ({ request }: { request: Request }): Promise<Response> => {
			try {
				return await handleRequest(request);
			} catch (error) {
				options.onError?.(error);
				return jsonRpcError(500, -32603, "Internal server error");
			}
		},
		GET: () => mcpMethodNotAllowed(),
		DELETE: () => mcpMethodNotAllowed(),
		OPTIONS: () => mcpPreflight(options.allowedHeaders),
	};
}
