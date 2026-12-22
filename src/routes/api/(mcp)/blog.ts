import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createFileRoute } from "@tanstack/react-router";
import { createBlogMcpServer } from "#/features/blog/mcp/execute.server";
import { resolveMcpToken } from "#/features/blog/mcp/tokens.server";

/* 轻量内存限流：每 IP 每分钟最多 60 次 MCP 请求 */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 60;
const rateBuckets = new Map<string, number[]>();

function allowRequest(request: Request): boolean {
	const ip =
		request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
		request.headers.get("x-real-ip") ||
		"local";
	const now = Date.now();
	const recent = (rateBuckets.get(ip) ?? []).filter(
		(timestamp) => now - timestamp < RATE_WINDOW_MS,
	);
	if (recent.length >= RATE_MAX) {
		rateBuckets.set(ip, recent);
		return false;
	}
	recent.push(now);
	rateBuckets.set(ip, recent);
	if (rateBuckets.size > 5000) rateBuckets.clear();
	return true;
}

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
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	await server.connect(transport);
	try {
		return await transport.handleRequest(request);
	} finally {
		await server.close().catch(() => {
			// 忽略关闭异常
		});
	}
}

function methodNotAllowed(allow: string): Response {
	return jsonRpcError(
		405,
		-32000,
		"Only POST is supported (stateless Streamable HTTP JSON mode).",
		{ Allow: allow },
	);
}

export const Route = createFileRoute("/api/(mcp)/blog")({
	server: {
		handlers: {
			POST: async ({ request }) => {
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
		},
	},
});
