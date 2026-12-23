import { resolveMcpToken } from "#/modules/mcp/infrastructure/tokens.server";
import { createMemoryRateLimiter } from "#/server/mcp/rate-limit.server";
import { handleStatelessMcpRequest } from "#/server/mcp/streamable-http.server";
import { createBlogMcpServer } from "./server";

/* 轻量内存限流：每 IP 每分钟最多 60 次 MCP 请求 */
const allowRequest = createMemoryRateLimiter({
	windowMs: 60_000,
	max: 60,
});

function getBearerToken(request: Request): string | null {
	const authorization = request.headers.get("authorization");
	if (authorization) {
		const match = /^Bearer\s+(.+)$/i.exec(authorization.trim());
		return match?.[1]?.trim() || null;
	}
	return request.headers.get("x-mcp-token")?.trim() || null;
}

function jsonRpcError(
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

async function handleBlogMcpRequest(request: Request): Promise<Response> {
	if (!allowRequest(request)) {
		return jsonRpcError(429, -32000, "Rate limit exceeded");
	}

	const rawToken = getBearerToken(request);
	if (!rawToken) {
		return jsonRpcError(
			401,
			-32001,
			"Missing MCP access token. Apply a token at /account/mcp/tokens and send Authorization: Bearer dam_mcp_...",
			{ "WWW-Authenticate": 'Bearer realm="dam-blog"' },
		);
	}

	const resolved = await resolveMcpToken(rawToken);
	if (!resolved.ok) {
		return jsonRpcError(401, -32001, resolved.message, {
			"WWW-Authenticate": 'Bearer realm="dam-blog"',
		});
	}

	const server = createBlogMcpServer(resolved.auth);
	return handleStatelessMcpRequest(request, server);
}

function methodNotAllowed(allow: string): Response {
	return jsonRpcError(
		405,
		-32000,
		"Only POST is supported (stateless Streamable HTTP JSON mode).",
		{ Allow: allow },
	);
}

export const handlers = {
	POST: async ({ request }: { request: Request }) => {
		try {
			return await handleBlogMcpRequest(request);
		} catch (error) {
			console.error(
				"[mcp-blog] request failed:",
				error instanceof Error ? error.message : error,
			);
			return jsonRpcError(500, -32603, "Internal server error");
		}
	},
	GET: () => methodNotAllowed("POST, OPTIONS"),
	DELETE: () => methodNotAllowed("POST, OPTIONS"),
	OPTIONS: () =>
		new Response(null, {
			status: 204,
			headers: {
				"Access-Control-Allow-Origin": "*",
				"Access-Control-Allow-Methods": "POST, OPTIONS",
				"Access-Control-Allow-Headers":
					"Content-Type, Accept, Authorization, X-MCP-Token, Mcp-Session-Id, MCP-Protocol-Version",
			},
		}),
};
