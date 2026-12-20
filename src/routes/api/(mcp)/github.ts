import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
	parseGithubRequestToken,
	runWithGithubRequestAuth,
} from "#/features/projects/github-mcp/request-auth";
import {
	getGithubOverview,
	getProjectActivity,
	getProjectCode,
	getProjectCommit,
	getProjectCommits,
	getProjectReadme,
	getProjectRepos,
} from "#/features/projects/github-mcp/server";
import { getMcpToolInfo } from "#/features/projects/github-mcp/tools";

const OWNER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const SHA_PATTERN = /^[0-9a-f]{7,40}$/i;

const ownerArg = z
	.string()
	.regex(OWNER_PATTERN)
	.describe("GitHub owner/org, e.g. juwenzhang or lhx-space");
const repoArg = z
	.string()
	.regex(REPO_PATTERN)
	.describe("Repository name, e.g. searchlight");
const shaArg = z
	.string()
	.regex(SHA_PATTERN)
	.describe("Commit SHA (7-40 hex chars)");

function toolMeta(name: string): { title: string; description: string } {
	const info = getMcpToolInfo(name);
	return {
		title: info?.title ?? name,
		description: info?.description ?? "",
	};
}

function textResult(data: unknown) {
	return {
		content: [
			{
				type: "text" as const,
				text: JSON.stringify(data ?? null, null, 2),
			},
		],
	};
}

function errorResult(message: string) {
	return {
		content: [{ type: "text" as const, text: message }],
		isError: true,
	};
}

async function runTool<T>(fn: () => Promise<T>) {
	try {
		return textResult(await fn());
	} catch (error) {
		return errorResult(
			error instanceof Error ? error.message : "tool execution failed",
		);
	}
}

/** 每次请求创建一个无状态 McpServer，注册与本站 Server Functions 同源的 GitHub 工具 */
function createGithubMcpServer() {
	const server = new McpServer({ name: "dam-github", version: "1.0.0" });

	server.registerTool("list_projects", toolMeta("list_projects"), async () =>
		runTool(() => getProjectRepos()),
	);

	server.registerTool(
		"get_repo",
		{
			...toolMeta("get_repo"),
			inputSchema: { owner: ownerArg, repo: repoArg },
		},
		async ({ owner, repo }) =>
			runTool(async () => {
				const repos = await getProjectRepos();
				return (
					repos.find((item) => item.owner === owner && item.repo === repo) ?? {
						error: `repository ${owner}/${repo} not found in portfolio`,
					}
				);
			}),
	);

	server.registerTool(
		"list_commits",
		{
			...toolMeta("list_commits"),
			inputSchema: {
				owner: ownerArg,
				repo: repoArg,
				page: z.number().int().min(1).max(50).optional(),
			},
		},
		async ({ owner, repo, page }) =>
			runTool(() =>
				getProjectCommits({
					data: { owner, repo, page: page ?? 1 },
				}),
			),
	);

	server.registerTool(
		"get_commit",
		{
			...toolMeta("get_commit"),
			inputSchema: { owner: ownerArg, repo: repoArg, sha: shaArg },
		},
		async ({ owner, repo, sha }) =>
			runTool(() => getProjectCommit({ data: { owner, repo, sha } })),
	);

	server.registerTool(
		"get_activity",
		{
			...toolMeta("get_activity"),
			inputSchema: { owner: ownerArg, repo: repoArg },
		},
		async ({ owner, repo }) =>
			runTool(() => getProjectActivity({ data: { owner, repo, page: 1 } })),
	);

	server.registerTool(
		"get_readme",
		{
			...toolMeta("get_readme"),
			inputSchema: {
				owner: ownerArg,
				repo: repoArg,
				lang: z.enum(["en", "zh"]).optional(),
			},
		},
		async ({ owner, repo, lang }) =>
			runTool(() =>
				getProjectReadme({
					data: { owner, repo, lang: lang ?? "en" },
				}),
			),
	);

	server.registerTool(
		"get_code",
		{
			...toolMeta("get_code"),
			inputSchema: {
				owner: ownerArg,
				repo: repoArg,
				path: z.string().max(300).optional(),
			},
		},
		async ({ owner, repo, path }) =>
			runTool(() =>
				getProjectCode({
					data: { owner, repo, path: path ?? "" },
				}),
			),
	);

	server.registerTool(
		"get_language_stats",
		toolMeta("get_language_stats"),
		async () => runTool(() => getGithubOverview()),
	);

	return server;
}

/* 轻量内存限流：每 IP 每分钟最多 30 次 MCP 请求 */
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 30;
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

async function handleMcpRequest(request: Request): Promise<Response> {
	const auth = parseGithubRequestToken(request);
	if (auth.malformed) {
		return new Response(
			JSON.stringify({
				jsonrpc: "2.0",
				id: null,
				error: {
					code: -32001,
					message: auth.placeholder
						? "Unresolved GitHub token placeholder detected. Your MCP client did not expand the environment variable (such as GITHUB_TOKEN); replace the placeholder with a real GitHub token in the client config, or configure the variable in the client's environment, then restart the client."
						: "Invalid GitHub token header. Use Authorization: Bearer <your GitHub token> (or X-GitHub-Token).",
				},
			}),
			{
				status: 401,
				headers: { "Content-Type": "application/json" },
			},
		);
	}

	if (!allowRequest(request)) {
		return new Response(
			JSON.stringify({
				jsonrpc: "2.0",
				id: null,
				error: { code: -32000, message: "Rate limit exceeded" },
			}),
			{
				status: 429,
				headers: { "Content-Type": "application/json" },
			},
		);
	}

	return runWithGithubRequestAuth(auth.token, async () => {
		const server = createGithubMcpServer();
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
	});
}

function methodNotAllowed(allow: string): Response {
	return new Response(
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
			headers: { "Content-Type": "application/json", Allow: allow },
		},
	);
}

export const Route = createFileRoute("/api/(mcp)/github")({
	server: {
		handlers: {
			POST: ({ request }) => handleMcpRequest(request),
			GET: () => methodNotAllowed("POST, OPTIONS"),
			DELETE: () => methodNotAllowed("POST, OPTIONS"),
			OPTIONS: () =>
				new Response(null, {
					status: 204,
					headers: {
						"Access-Control-Allow-Origin": "*",
						"Access-Control-Allow-Methods": "POST, OPTIONS",
						"Access-Control-Allow-Headers":
							"Content-Type, Accept, Authorization, X-GitHub-Token, Mcp-Session-Id, MCP-Protocol-Version",
					},
				}),
		},
	},
});
