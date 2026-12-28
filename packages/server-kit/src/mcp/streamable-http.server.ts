import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

/**
 * 以无状态 Streamable HTTP（JSON 响应模式）处理一次 MCP 请求。
 * 每次请求创建独立 transport，处理完成后关闭 server，避免跨请求状态泄漏。
 */
export async function handleStatelessMcpRequest(
	request: Request,
	server: McpServer,
	parsedBody?: unknown,
): Promise<Response> {
	const { WebStandardStreamableHTTPServerTransport } = await import(
		"@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"
	);
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined,
		enableJsonResponse: true,
	});
	await server.connect(transport);
	try {
		return await transport.handleRequest(
			request,
			parsedBody === undefined ? undefined : { parsedBody },
		);
	} finally {
		await server.close().catch(() => {
			// 忽略关闭异常，避免覆盖原始响应
		});
	}
}
