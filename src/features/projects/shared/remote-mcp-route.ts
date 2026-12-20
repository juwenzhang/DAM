import { z } from "zod";
import type {
	RemoteMcpConnection,
	RemoteToolInfo,
	RemoteToolResponse,
} from "./remote-types";

interface HandlerContext {
	request: Request;
}

export interface RemoteMcpHandlerOptions<
	TConnection extends RemoteMcpConnection = RemoteMcpConnection,
> {
	rateMax: number;
	rateWindowMs?: number;
	/** 标准 MCP 模式下暴露的服务器名称 */
	serverName: string;
	/** 各引擎的工具清单；MCP 模式下以 `<engine>_<tool>` 暴露 */
	toolsByEngine: Record<string, RemoteToolInfo[]>;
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

function mcpErrorResponse(
	status: number,
	code: number,
	message: string,
): Response {
	return jsonResponse(status, {
		jsonrpc: "2.0",
		id: null,
		error: { code, message },
	});
}

function isMcpMessage(value: unknown): boolean {
	if (typeof value !== "object" || value === null) return false;
	const record = value as Record<string, unknown>;
	return record.jsonrpc === "2.0" || typeof record.method === "string";
}

function isMcpBody(body: unknown): boolean {
	if (Array.isArray(body)) return body.some(isMcpMessage);
	return isMcpMessage(body);
}

const connectionArgSchema = z
	.union([
		z.looseObject({
			type: z
				.string()
				.optional()
				.describe("Engine type, e.g. postgres / kafka / qdrant / etcd"),
			url: z
				.string()
				.optional()
				.describe("Connection URL, e.g. postgres://user:pass@host:5432/db"),
			host: z.string().optional(),
			port: z.union([z.number(), z.string()]).optional(),
			user: z.string().optional(),
			password: z.string().optional(),
			apiKey: z.string().optional(),
			database: z.string().optional(),
			ssl: z.boolean().optional(),
		}),
		z.string(),
	])
	.describe(
		'Target connection for this call: an object such as {"type":"postgres","url":"postgres://user:pass@host:5432/db"}. Pass it in arguments.connection every time; never stored on the server.',
	);

const toolInputSchema = z.looseObject({
	connection: connectionArgSchema,
});

/** 从工具调用参数中解析连接信息，并固定为当前工具所属引擎 */
function resolveConnection(
	raw: unknown,
	engine: string,
): { connection: RemoteMcpConnection | null; error?: string } {
	let value: unknown = raw;
	if (typeof raw === "string") {
		const text = raw.trim();
		if (!text) {
			return { connection: null, error: "connection must not be empty." };
		}
		if (text.startsWith("{")) {
			try {
				value = JSON.parse(text);
			} catch {
				return {
					connection: null,
					error: "connection string is not valid JSON.",
				};
			}
		} else {
			value = { type: engine, url: text };
		}
	}

	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return {
			connection: null,
			error:
				'Missing or invalid "connection" argument. Pass an object like {"type":"postgres","url":"postgres://user:pass@host:5432/db"} (or a connection URL string).',
		};
	}

	const record: Record<string, unknown> = {
		...(value as Record<string, unknown>),
	};
	const providedType =
		typeof record.type === "string" ? record.type.trim() : "";
	if (providedType && providedType !== engine) {
		return {
			connection: null,
			error: `connection.type "${providedType}" does not match tool engine "${engine}". Use the ${providedType}_* tools for that engine.`,
		};
	}
	record.type = engine;

	if (typeof record.port === "string" && record.port.trim()) {
		const port = Number(record.port.trim());
		if (!Number.isInteger(port) || port < 1 || port > 65535) {
			return {
				connection: null,
				error: "connection.port must be an integer between 1 and 65535.",
			};
		}
		record.port = port;
	}
	if (typeof record.ssl === "string") {
		const flag = record.ssl.trim().toLowerCase();
		if (flag === "true" || flag === "false") {
			record.ssl = flag === "true";
		}
	}

	return { connection: record as unknown as RemoteMcpConnection };
}

/** 远程 MCP 工具端点：POST 执行 / 限流 / 错误响应处理（兼容 JSON 信封与标准 MCP） */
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

	/** 标准 MCP Streamable HTTP（无状态 JSON 模式）处理 */
	const handleMcpRequest = async (
		request: Request,
		body: unknown,
	): Promise<Response> => {
		const [{ McpServer }, { WebStandardStreamableHTTPServerTransport }] =
			await Promise.all([
				import("@modelcontextprotocol/sdk/server/mcp.js"),
				import("@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js"),
			]);

		const server = new McpServer({
			name: options.serverName,
			version: "1.0.0",
		});

		for (const [engine, tools] of Object.entries(options.toolsByEngine)) {
			for (const info of tools) {
				const exposedName = `${engine}_${info.name}`;
				server.registerTool(
					exposedName,
					{
						title: `${engine} ${info.name}`,
						description: `[${engine}] ${info.description}`,
						inputSchema: toolInputSchema,
					},
					async (args) => {
						try {
							const rawArgs = args as Record<string, unknown>;
							const { connection: rawConnection, ...toolArgs } = rawArgs;
							const resolved = resolveConnection(rawConnection, engine);
							if (!resolved.connection) {
								return {
									content: [
										{
											type: "text" as const,
											text: resolved.error ?? "invalid connection",
										},
									],
									isError: true,
								};
							}
							const result = await options.run(
								resolved.connection as TConnection,
								info.name,
								toolArgs,
							);
							return {
								content: result.content.map((item) => ({
									type: "text" as const,
									text: item.text,
								})),
								...(result.isError ? { isError: true } : {}),
							};
						} catch (error) {
							return {
								content: [
									{
										type: "text" as const,
										text:
											error instanceof Error
												? error.message
												: "tool execution failed",
									},
								],
								isError: true,
							};
						}
					},
				);
			}
		}

		const transport = new WebStandardStreamableHTTPServerTransport({
			sessionIdGenerator: undefined,
			enableJsonResponse: true,
		});
		await server.connect(transport);
		try {
			return await transport.handleRequest(request, { parsedBody: body });
		} finally {
			await server.close().catch(() => {
				// 忽略关闭异常
			});
		}
	};

	return {
		POST: async ({ request }: HandlerContext): Promise<Response> => {
			if (!allowRequest(request)) {
				return jsonResponse(429, {
					jsonrpc: "2.0",
					id: null,
					error: { code: -32000, message: "Rate limit exceeded" },
					isError: true,
					content: [{ type: "text", text: "Rate limit exceeded" }],
				});
			}

			let rawBody: string;
			try {
				rawBody = await request.text();
			} catch {
				return jsonResponse(400, {
					isError: true,
					content: [{ type: "text", text: "invalid request body" }],
				});
			}

			let body: unknown = null;
			if (rawBody) {
				try {
					body = JSON.parse(rawBody);
				} catch {
					return jsonResponse(400, {
						jsonrpc: "2.0",
						id: null,
						error: { code: -32700, message: "Parse error" },
						isError: true,
						content: [{ type: "text", text: "invalid JSON body" }],
					});
				}
			}

			if (isMcpBody(body)) {
				try {
					return await handleMcpRequest(request, body);
				} catch (error) {
					return mcpErrorResponse(
						500,
						-32603,
						error instanceof Error ? error.message : "internal error",
					);
				}
			}

			try {
				const envelope = (body ?? {}) as {
					connection?: unknown;
					tool?: unknown;
					arguments?: unknown;
				};
				const result = await options.run(
					envelope.connection as TConnection,
					envelope.tool as string,
					envelope.arguments,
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
			new Response(
				JSON.stringify({
					jsonrpc: "2.0",
					id: null,
					error: {
						code: -32000,
						message:
							"Only POST is supported (stateless Streamable HTTP JSON mode).",
					},
				}),
				{
					status: 405,
					headers: {
						"Content-Type": "application/json",
						Allow: "POST, OPTIONS",
					},
				},
			),
		OPTIONS: () =>
			new Response(null, {
				status: 204,
				headers: {
					"Access-Control-Allow-Origin": "*",
					"Access-Control-Allow-Methods": "POST, OPTIONS",
					"Access-Control-Allow-Headers":
						"Content-Type, Accept, Authorization, Mcp-Session-Id, MCP-Protocol-Version",
				},
			}),
	};
}
