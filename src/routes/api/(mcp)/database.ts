import { createFileRoute } from "@tanstack/react-router";
import type { RemoteDbConnection } from "#/features/projects/database-remote";

/* 轻量内存限流：每 IP 每分钟最多 20 次远程数据库工具调用 */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 20;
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

function jsonResponse(status: number, data: unknown): Response {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "Content-Type": "application/json" },
	});
}

export const Route = createFileRoute("/api/(mcp)/database")({
	server: {
		handlers: {
			POST: async ({ request }) => {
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
					// 动态导入，避免服务端数据库驱动进入客户端包
					const { runDatabaseTool } = await import(
						"#/features/projects/database-remote"
					);
					const result = await runDatabaseTool(
						body.connection as RemoteDbConnection,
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
								text:
									error instanceof Error ? error.message : "invalid request",
							},
						],
					});
				}
			},
			GET: () =>
				new Response("Method Not Allowed", {
					status: 405,
					headers: { Allow: "POST" },
				}),
			OPTIONS: () => new Response(null, { status: 204 }),
		},
	},
});
