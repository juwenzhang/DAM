import type { McpAuthContext } from "#/modules/mcp/contracts/types";
import { resolveMcpToken } from "#/modules/mcp/infrastructure/tokens.server";
import {
	createStatelessMcpHandlers,
	getBearerToken,
	jsonRpcError,
} from "#/server/mcp/http-handler.server";
import { createBlogMcpServer } from "./server";

const WWW_AUTHENTICATE = 'Bearer realm="dam-blog"';

export const handlers = createStatelessMcpHandlers<McpAuthContext>({
	rateMax: 60,
	allowedHeaders: [
		"Content-Type",
		"Accept",
		"Authorization",
		"X-MCP-Token",
		"Mcp-Session-Id",
		"MCP-Protocol-Version",
	],
	authenticate: async (request) => {
		const rawToken = getBearerToken(request);
		if (!rawToken) {
			return {
				ok: false,
				response: jsonRpcError(
					401,
					-32001,
					"Missing MCP access token. Apply a token at /account/mcp/tokens and send Authorization: Bearer dam_mcp_...",
					{ "WWW-Authenticate": WWW_AUTHENTICATE },
				),
			};
		}

		const resolved = await resolveMcpToken(rawToken);
		if (!resolved.ok) {
			return {
				ok: false,
				response: jsonRpcError(401, -32001, resolved.message, {
					"WWW-Authenticate": WWW_AUTHENTICATE,
				}),
			};
		}

		return { ok: true, context: resolved.auth };
	},
	createServer: (auth) => createBlogMcpServer(auth),
	onError: (error) => {
		console.error(
			"[mcp-blog] request failed:",
			error instanceof Error ? error.message : error,
		);
	},
});
