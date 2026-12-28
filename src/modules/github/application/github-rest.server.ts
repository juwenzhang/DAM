import type { Actor } from "@dam/contracts/auth/actor";
import {
	type ApiJsonOptions,
	apiError,
	parseIntQuery,
} from "@dam/server-kit/http/api-response.server";
import {
	type ApiActorResolution,
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	getProjectRepos,
	type ProjectRepo,
} from "#/modules/github/web/functions";

const GITHUB_OWNER_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const GITHUB_REPO_PATTERN = /^[A-Za-z0-9._-]{1,100}$/;
const GITHUB_SHA_PATTERN = /^[0-9a-f]{7,40}$/i;
const MAX_CODE_PATH_LENGTH = 300;

export interface GithubRepoTarget {
	owner: string;
	repo: string;
}

export type GithubParsed<T> =
	| { ok: true; value: T }
	| { ok: false; response: Response };

/** `/api/v1/github/*` 入口：统一 Actor 解析 + API Key 需要 github:read scope */
export async function resolveGithubRestActor(
	request: Request,
): Promise<ApiActorResolution> {
	const resolution = await resolveApiRequestActor(request);
	if (!resolution.ok) return resolution;
	const scopeError = apiKeyScopeError(resolution.actor, "github:read");
	if (scopeError) return { ok: false, response: scopeError };
	return resolution;
}

export function githubCacheOptions(actor: Actor): ApiJsonOptions {
	return actor.kind === "anonymous"
		? {
				cacheControl:
					"public, max-age=60, s-maxage=300, stale-while-revalidate=60",
			}
		: {
				cacheControl: "private, no-store",
				headers: { Vary: "Cookie, Authorization" },
			};
}

export function parseGithubRepoTarget(
	params: Record<string, string | undefined> | undefined,
): GithubParsed<GithubRepoTarget> {
	const owner = params?.owner?.trim() ?? "";
	const repo = params?.repo?.trim() ?? "";
	if (!GITHUB_OWNER_PATTERN.test(owner)) {
		return {
			ok: false,
			response: apiError(400, "invalid_owner", "owner is invalid"),
		};
	}
	if (!GITHUB_REPO_PATTERN.test(repo)) {
		return {
			ok: false,
			response: apiError(400, "invalid_repo", "repo is invalid"),
		};
	}
	return { ok: true, value: { owner, repo } };
}

export function parseGithubSha(
	params: Record<string, string | undefined> | undefined,
): GithubParsed<string> {
	const sha = params?.sha?.trim() ?? "";
	if (!GITHUB_SHA_PATTERN.test(sha)) {
		return {
			ok: false,
			response: apiError(400, "invalid_sha", "sha is invalid"),
		};
	}
	return { ok: true, value: sha };
}

export function parseGithubPage(url: URL): GithubParsed<number> {
	const page = parseIntQuery(url.searchParams, "page", {
		defaultValue: 1,
		min: 1,
		max: 50,
	});
	if (!page.ok) {
		return {
			ok: false,
			response: apiError(400, "invalid_query", page.message),
		};
	}
	return { ok: true, value: page.value };
}

export function parseGithubLang(url: URL): GithubParsed<"en" | "zh"> {
	const raw = url.searchParams.get("lang")?.trim().toLowerCase() || "en";
	if (raw !== "en" && raw !== "zh") {
		return {
			ok: false,
			response: apiError(400, "invalid_query", "lang must be en or zh"),
		};
	}
	return { ok: true, value: raw };
}

export function parseGithubCodePath(url: URL): GithubParsed<string> {
	const path = (url.searchParams.get("path") ?? "")
		.trim()
		.replace(/^\/+|\/+$/g, "");
	if (path.length > MAX_CODE_PATH_LENGTH || path.split("/").includes("..")) {
		return {
			ok: false,
			response: apiError(400, "invalid_query", "path is invalid"),
		};
	}
	return { ok: true, value: path };
}

function sameRepoTarget(item: ProjectRepo, target: GithubRepoTarget): boolean {
	return (
		item.owner.toLowerCase() === target.owner.toLowerCase() &&
		item.repo.toLowerCase() === target.repo.toLowerCase()
	);
}

/**
 * GitHub REST 只允许访问作品集中公开展示的仓库，避免用站点 Token 访问任意外部 / 私有仓库。
 */
export async function findPortfolioRepo(
	target: GithubRepoTarget,
): Promise<GithubParsed<ProjectRepo>> {
	try {
		const repos = await getProjectRepos();
		const match = repos.find((item) => sameRepoTarget(item, target));
		if (!match) {
			return {
				ok: false,
				response: apiError(
					404,
					"github_repo_not_found",
					"Repository " +
						target.owner +
						"/" +
						target.repo +
						" not found in portfolio",
				),
			};
		}
		return { ok: true, value: match };
	} catch (error) {
		return { ok: false, response: apiErrorFromUnknown(error) };
	}
}

export async function ensurePortfolioRepo(
	target: GithubRepoTarget,
): Promise<Response | null> {
	const result = await findPortfolioRepo(target);
	return result.ok ? null : result.response;
}
