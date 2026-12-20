import { AsyncLocalStorage } from "node:async_hooks";
import { Octokit } from "@octokit/rest";

export interface GithubRequestAuthContext {
	/** 当前 MCP 请求携带的用户 GitHub Token；未携带时为 null（使用免认证公开接口） */
	token: string | null;
	/** 当前请求专用的 Octokit 客户端 */
	client: Octokit;
}

const storage = new AsyncLocalStorage<GithubRequestAuthContext>();

/**
 * 为单次 MCP 请求建立 GitHub 认证上下文。
 * 站点页面（Server Functions）不会进入该上下文，仍使用服务端环境变量里的站点 Token；
 * MCP 请求只使用客户端自带的 Token（或匿名公开接口），不会消耗站点所有者 Token。
 */
export function runWithGithubRequestAuth<T>(
	token: string | null,
	fn: () => T,
): T {
	const normalized = token?.trim() || null;
	const client = new Octokit(normalized ? { auth: normalized } : undefined);
	return storage.run({ token: normalized, client }, fn);
}

export function getGithubRequestAuth(): GithubRequestAuthContext | undefined {
	return storage.getStore();
}

export interface ParsedGithubRequestToken {
	token: string | null;
	malformed: boolean;
	/** 客户端未展开环境变量占位符（如 `${GITHUB_TOKEN}`） */
	placeholder?: boolean;
}

/**
 * 从请求头解析用户 GitHub Token：
 * - 推荐 `Authorization: Bearer <token>`（Claude Code / .mcp.json 的 headers 写法）
 * - 兼容 `X-GitHub-Token: <token>`
 * - 未携带任何认证头 → token 为 null（匿名公开接口）
 * - 携带了认证头但格式不合法 → malformed
 */
export function parseGithubRequestToken(
	request: Request,
): ParsedGithubRequestToken {
	const authorization = request.headers.get("authorization");
	if (authorization !== null) {
		const match = authorization.trim().match(/^Bearer\s+(.+)$/i);
		if (!match) return { token: null, malformed: true };
		const token = match[1].trim();
		if (isPlaceholderToken(token)) {
			return { token: null, malformed: true, placeholder: true };
		}
		if (!isValidToken(token)) return { token: null, malformed: true };
		return { token, malformed: false };
	}

	const headerToken = request.headers.get("x-github-token");
	if (headerToken !== null) {
		const token = headerToken.trim();
		if (isPlaceholderToken(token)) {
			return { token: null, malformed: true, placeholder: true };
		}
		if (!isValidToken(token)) return { token: null, malformed: true };
		return { token, malformed: false };
	}

	return { token: null, malformed: false };
}

function isValidToken(token: string): boolean {
	return token.length > 0 && token.length <= 512 && !/\s/.test(token);
}

function isPlaceholderToken(token: string): boolean {
	return (
		/^\$\{[^}]+\}$/.test(token) || /^\$[A-Za-z_][A-Za-z0-9_]*$/.test(token)
	);
}
