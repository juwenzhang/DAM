import {
	createStatelessMcpHandlers,
	jsonRpcError,
} from "@dam/server-kit/mcp/http-handler.server";
import {
	operationErrorResult,
	textResult,
} from "@dam/server-kit/mcp/result.server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
	parseGithubRequestToken,
	runWithGithubRequestAuth,
} from "#/modules/github/infrastructure/request-auth.server";
import {
	getGithubOverview,
	getProjectActivity,
	getProjectCode,
	getProjectCommit,
	getProjectCommits,
	getProjectReadme,
	getProjectRepos,
} from "#/modules/github/web/functions";
import { getMcpToolInfo } from "./tools";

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

async function runTool<T>(fn: () => Promise<T>) {
	try {
		const result = textResult(await fn());
		return { content: result.content };
	} catch (error) {
		const result = operationErrorResult(error);
		return { content: result.content, isError: true as const };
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

export const handlers = createStatelessMcpHandlers<string | null>({
	rateMax: 30,
	allowedHeaders: [
		"Content-Type",
		"Accept",
		"Authorization",
		"X-GitHub-Token",
		"Mcp-Session-Id",
		"MCP-Protocol-Version",
	],
	authenticate: (request) => {
		const auth = parseGithubRequestToken(request);
		if (auth.malformed) {
			return {
				ok: false,
				response: jsonRpcError(
					401,
					-32001,
					auth.placeholder
						? "Unresolved GitHub token placeholder detected. Your MCP client did not expand the environment variable (such as GITHUB_TOKEN); replace the placeholder with a real GitHub token in the client config, or configure the variable in the client's environment, then restart the client."
						: "Invalid GitHub token header. Use Authorization: Bearer <your GitHub token> (or X-GitHub-Token).",
				),
			};
		}
		return {
			ok: true,
			context: auth.token,
			run: (fn) => runWithGithubRequestAuth(auth.token, fn),
		};
	},
	createServer: () => createGithubMcpServer(),
	onError: (error) => {
		console.error(
			"[mcp-github] request failed:",
			error instanceof Error ? error.message : error,
		);
	},
});
