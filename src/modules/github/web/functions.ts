import { Octokit } from "@octokit/rest";
import { createServerFn } from "@tanstack/react-start";
import { ANONYMOUS_ACTOR } from "#/modules/auth/contracts/actor";
import { renderMarkdownForActor } from "#/modules/blog/application/markdown.service.server";
import { getGithubRequestAuth } from "#/modules/github/infrastructure/request-auth.server";
import { getPublicProjects } from "#/modules/projects/application/project.service.server";
import type {
	ProjectSeed,
	ProjectStar,
	ProjectStatus,
} from "#/modules/projects/domain/project";
import { m } from "#/paraglide/messages";

/**
 * 作品集 GitHub 数据一律经 Server Functions 代理（CLAUDE.md 架构规则）。
 * 失败时返回兜底数据/空数组，不导致页面崩溃。
 */

/** 个人 / 默认 GitHub 客户端 */
const octokit = new Octokit({
	auth: process.env.GITHUB_TOKEN || undefined,
});

/**
 * 组织 GitHub 客户端：仅当显式配置 GITHUB_ORG_TOKEN 时使用（例如 lhx-space 要求 token 有效期 ≤ 366 天）；
 * 未配置时组织仓库直接走免费公开 API（避免用个人 token 撞 403）。
 */
const GITHUB_ORG_TOKEN = process.env.GITHUB_ORG_TOKEN || "";
const orgOctokit = new Octokit({
	auth: GITHUB_ORG_TOKEN || undefined,
});

/** 无认证公开客户端：免费 API（限额较低），用于组织仓库回退/默认。 */
const publicOctokit = new Octokit();

async function resolveGithubIdentity(): Promise<{
	login: string;
	orgs: string[];
}> {
	const { getGithubIdentity } = await import(
		"#/modules/github/application/github-identity.server"
	);
	return getGithubIdentity();
}

function clientForOwner(owner?: string, orgs: readonly string[] = []): Octokit {
	// MCP 请求上下文：只使用客户端自带的用户 Token（或匿名公开客户端），绝不回退到站点 Token
	const requestAuth = getGithubRequestAuth();
	if (requestAuth) return requestAuth.client;

	if (owner && orgs.some((org) => org.toLowerCase() === owner.toLowerCase())) {
		return GITHUB_ORG_TOKEN ? orgOctokit : publicOctokit;
	}
	return octokit;
}

/** MCP 请求上下文内禁用全局内存缓存，避免不同用户 Token 之间串数据 */
function isRequestScopedGithubCall(): boolean {
	return getGithubRequestAuth() !== undefined;
}

/** 用户显式提供 Token 时，无效凭证（401）直接透出，而不是静默返回兜底数据 */
function shouldSurfaceGithubError(): boolean {
	return Boolean(getGithubRequestAuth()?.token);
}

function isUnauthorizedError(error: unknown): boolean {
	const status =
		typeof error === "object" && error !== null
			? (error as { status?: unknown }).status
			: undefined;
	return status === 401;
}

async function safeCall<T>(
	call: (client: Octokit) => Promise<T>,
	fallback: T,
	owner?: string,
): Promise<T> {
	const requestAuth = getGithubRequestAuth();
	if (requestAuth) {
		try {
			return await call(requestAuth.client);
		} catch (error) {
			// 无效用户 Token 直接报错；权限/组织策略/限流等失败回退到免认证公开接口
			if (requestAuth.token && isUnauthorizedError(error)) throw error;
			try {
				return await call(publicOctokit);
			} catch {
				return fallback;
			}
		}
	}

	try {
		const identity = await resolveGithubIdentity();
		return await call(clientForOwner(owner, identity.orgs));
	} catch {
		try {
			return await call(publicOctokit);
		} catch {
			return fallback;
		}
	}
}

const SAFE_OWNER = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const SAFE_REPO = /^[A-Za-z0-9._-]{1,100}$/;
const SAFE_SHA = /^[0-9a-f]{7,40}$/i;

const COMMITS_PER_PAGE = 20;
const PATCH_MAX_CHARS = 6000;

export interface ProjectRepo {
	owner: string;
	repo: string;
	fullName: string;
	title: string;
	description: string;
	descriptionEn?: string;
	/** 后台维护的项目详情 Markdown（在概览页渲染，优先于 GitHub README 展示） */
	detailMarkdown: string;
	detailMarkdownEn: string;
	coverImage?: string;
	url: string;
	homepage: string | null;
	language: string | null;
	stars: number;
	forks: number;
	topics: string[];
	createdAt: string;
	pushedAt: string;
	status?: ProjectStatus;
	techStack: string[];
	techStackEn?: string[];
	star: ProjectStar;
}

export interface CommitItem {
	sha: string;
	shortSha: string;
	message: string;
	authorName: string;
	authorLogin: string | null;
	date: string;
	url: string;
}

export interface CommitFile {
	filename: string;
	previousFilename?: string;
	status: string;
	additions: number;
	deletions: number;
	changes: number;
	patch: string | null;
	truncated: boolean;
}

export interface CommitDetail extends CommitItem {
	body: string;
	stats: { additions: number; deletions: number; total: number };
	files: CommitFile[];
}

function seedFallback(seed: ProjectSeed): ProjectRepo {
	const fullName = `${seed.owner}/${seed.repo}`;
	return {
		owner: seed.owner,
		repo: seed.repo,
		fullName,
		title: seed.title ?? seed.repo,
		description: seed.description ?? "",
		descriptionEn: seed.descriptionEn,
		detailMarkdown: seed.detailMarkdown ?? "",
		detailMarkdownEn: seed.detailMarkdownEn ?? "",
		coverImage: seed.coverImage,
		url: `https://github.com/${fullName}`,
		homepage: null,
		language: null,
		stars: 0,
		forks: 0,
		topics: [],
		createdAt: "",
		pushedAt: "",
		status: seed.status,
		techStack: seed.techStack,
		techStackEn: seed.techStackEn,
		star: seed.star,
	};
}

/* 每个 server 实例的内存缓存，避免每次请求都打 GitHub API */
let repoCache: { at: number; data: ProjectRepo[] } | null = null;
const REPO_CACHE_TTL = 5 * 60 * 1000;

/** 项目资料更新后清理进程内 GitHub 仓库缓存 */
export function clearProjectRepoCache(): void {
	repoCache = null;
	void import("#/modules/github/application/github-identity.server")
		.then(({ clearGithubIdentityCache }) => clearGithubIdentityCache())
		.catch(() => {
			// 身份缓存清理失败不影响主流程
		});
}

export const getProjectRepos = createServerFn({ method: "GET" }).handler(
	async (): Promise<ProjectRepo[]> => {
		const bypassCache = isRequestScopedGithubCall();
		if (
			!bypassCache &&
			repoCache &&
			Date.now() - repoCache.at < REPO_CACHE_TTL
		) {
			return repoCache.data;
		}

		const projects = await getPublicProjects();
		const featured = projects.filter((seed) => seed.featured !== false);
		const results = await Promise.all(
			featured.map(async (seed) => {
				const fallback = seedFallback(seed);
				return safeCall(
					async (client) => {
						const { data } = await client.rest.repos.get({
							owner: seed.owner,
							repo: seed.repo,
						});
						return {
							...fallback,
							description: data.description || fallback.description,
							url: data.html_url,
							homepage: data.homepage || null,
							language: data.language ?? null,
							stars: data.stargazers_count ?? 0,
							forks: data.forks_count ?? 0,
							topics: data.topics ?? [],
							createdAt: data.created_at ?? "",
							pushedAt: data.pushed_at ?? "",
						};
					},
					fallback,
					seed.owner,
				);
			}),
		);

		if (!bypassCache) repoCache = { at: Date.now(), data: results };
		return results;
	},
);

function validateRepoTarget(data: unknown): {
	owner: string;
	repo: string;
	page: number;
} {
	if (typeof data !== "object" || data === null) {
		throw new Error("invalid arguments");
	}
	const { owner, repo, page } = data as Record<string, unknown>;
	if (typeof owner !== "string" || !SAFE_OWNER.test(owner)) {
		throw new Error("invalid owner");
	}
	if (typeof repo !== "string" || !SAFE_REPO.test(repo)) {
		throw new Error("invalid repo");
	}
	const safePage =
		typeof page === "number" && Number.isInteger(page) && page > 0 && page <= 50
			? page
			: 1;
	return { owner, repo, page: safePage };
}

export const getProjectCommits = createServerFn({ method: "GET" })
	.validator(validateRepoTarget)
	.handler(async (ctx): Promise<CommitItem[]> => {
		const { owner, repo, page } = ctx.data;
		return safeCall<CommitItem[]>(
			async (client) => {
				const { data } = await client.rest.repos.listCommits({
					owner,
					repo,
					per_page: COMMITS_PER_PAGE,
					page,
				});
				return data.map((commit) => ({
					sha: commit.sha,
					shortSha: commit.sha.slice(0, 7),
					message: commit.commit.message.split("\n")[0] ?? "",
					authorName: commit.commit.author?.name ?? "unknown",
					authorLogin: commit.author?.login ?? null,
					date: commit.commit.author?.date ?? "",
					url: commit.html_url,
				}));
			},
			[],
			owner,
		);
	});

export const getProjectCommit = createServerFn({ method: "GET" })
	.validator((data: unknown) => {
		const base = validateRepoTarget({
			...(typeof data === "object" && data !== null ? data : {}),
		});
		const { sha } = data as Record<string, unknown>;
		if (typeof sha !== "string" || !SAFE_SHA.test(sha)) {
			throw new Error("invalid sha");
		}
		return { owner: base.owner, repo: base.repo, sha };
	})
	.handler(async (ctx): Promise<CommitDetail | null> => {
		const { owner, repo, sha } = ctx.data;
		return safeCall<CommitDetail | null>(
			async (client) => {
				const { data } = await client.rest.repos.getCommit({
					owner,
					repo,
					ref: sha,
				});
				const files: CommitFile[] = (data.files ?? []).map((file) => {
					const patch = file.patch ?? null;
					const truncated = patch !== null && patch.length > PATCH_MAX_CHARS;
					return {
						filename: file.filename,
						previousFilename: file.previous_filename,
						status: file.status ?? "modified",
						additions: file.additions ?? 0,
						deletions: file.deletions ?? 0,
						changes: file.changes ?? 0,
						patch: truncated
							? `${patch.slice(0, PATCH_MAX_CHARS)}\n${m.project_diff_truncated()}`
							: patch,
						truncated,
					};
				});

				return {
					sha: data.sha,
					shortSha: data.sha.slice(0, 7),
					message: data.commit.message.split("\n")[0] ?? "",
					body: data.commit.message,
					authorName: data.commit.author?.name ?? "unknown",
					authorLogin: data.author?.login ?? null,
					date: data.commit.author?.date ?? "",
					url: data.html_url,
					stats: {
						additions: data.stats?.additions ?? 0,
						deletions: data.stats?.deletions ?? 0,
						total: data.stats?.total ?? 0,
					},
					files,
				};
			},
			null,
			owner,
		);
	});

export interface ActivityPoint {
	/** 月份 YYYY-MM */
	month: string;
	/** 该月提交数 */
	count: number;
}

const activityCache = new Map<string, { at: number; data: ActivityPoint[] }>();
const ACTIVITY_CACHE_TTL = 10 * 60 * 1000;

function monthKey(date: Date): string {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
}

function fillMissingMonths(counts: Map<string, number>): ActivityPoint[] {
	if (counts.size === 0) return [];
	const keys = [...counts.keys()].sort();
	const startKey = keys[0];
	const endKey = keys[keys.length - 1];
	const [startYear, startMonth] = startKey.split("-").map(Number);
	const [endYear, endMonth] = endKey.split("-").map(Number);
	const points: ActivityPoint[] = [];
	let year = startYear;
	let month = startMonth;
	while (year < endYear || (year === endYear && month <= endMonth)) {
		const key = `${year}-${String(month).padStart(2, "0")}`;
		points.push({ month: key, count: counts.get(key) ?? 0 });
		month += 1;
		if (month > 12) {
			month = 1;
			year += 1;
		}
	}
	return points;
}

async function fetchActivityByContributors(
	owner: string,
	repo: string,
): Promise<ActivityPoint[]> {
	for (let attempt = 0; attempt < 3; attempt++) {
		const data = await safeCall<unknown>(
			async (client) => {
				const res = await client.rest.repos.getContributorsStats({
					owner,
					repo,
				});
				return res.data;
			},
			null,
			owner,
		);
		const raw: unknown = data ?? null;
		if (Array.isArray(raw)) {
			const counts = new Map<string, number>();
			for (const contributor of raw) {
				if (typeof contributor !== "object" || contributor === null) continue;
				const weeks = (contributor as { weeks?: unknown }).weeks;
				if (!Array.isArray(weeks)) continue;
				for (const week of weeks) {
					if (typeof week !== "object" || week === null) continue;
					const record = week as { w?: unknown; c?: unknown };
					if (typeof record.w !== "number" || typeof record.c !== "number") {
						continue;
					}
					const key = monthKey(new Date(record.w * 1000));
					counts.set(key, (counts.get(key) ?? 0) + record.c);
				}
			}
			if (counts.size > 0) return fillMissingMonths(counts);
		}
		// GitHub 在后台计算统计时返回 202（空结果），稍等重试
		await new Promise((resolve) => setTimeout(resolve, 800));
	}
	return [];
}

async function fetchActivityByCommits(
	owner: string,
	repo: string,
): Promise<ActivityPoint[]> {
	const counts = new Map<string, number>();
	let page = 1;
	while (page <= 5) {
		const data = await safeCall<unknown[]>(
			async (client) => {
				const res = await client.rest.repos.listCommits({
					owner,
					repo,
					per_page: 100,
					page,
				});
				return res.data as unknown[];
			},
			[],
			owner,
		);
		if (!Array.isArray(data) || data.length === 0) break;
		for (const commit of data) {
			if (typeof commit !== "object" || commit === null) continue;
			const record = commit as {
				commit?: { author?: { date?: string }; committer?: { date?: string } };
			};
			const iso =
				record.commit?.author?.date ?? record.commit?.committer?.date ?? "";
			if (!iso) continue;
			const date = new Date(iso);
			if (Number.isNaN(date.getTime())) continue;
			const key = monthKey(date);
			counts.set(key, (counts.get(key) ?? 0) + 1);
		}
		if (data.length < 100) break;
		page += 1;
	}
	return fillMissingMonths(counts);
}

/** 仓库全历史提交活动（按月聚合），用于 ECharts 折线图 */
export const getProjectActivity = createServerFn({ method: "GET" })
	.validator(validateRepoTarget)
	.handler(async (ctx): Promise<ActivityPoint[]> => {
		const { owner, repo } = ctx.data;
		const bypassCache = isRequestScopedGithubCall();
		const cacheKey = `${owner}/${repo}`;
		const cached = activityCache.get(cacheKey);
		if (!bypassCache && cached && Date.now() - cached.at < ACTIVITY_CACHE_TTL) {
			return cached.data;
		}

		try {
			let points = await fetchActivityByContributors(owner, repo);
			if (points.length === 0) {
				points = await fetchActivityByCommits(owner, repo);
			}
			if (!bypassCache && points.length > 0) {
				activityCache.set(cacheKey, { at: Date.now(), data: points });
			}
			return points;
		} catch (error) {
			if (shouldSurfaceGithubError()) throw error;
			return [];
		}
	});

/* ── 全仓库语言占比（作品集首页柱状图） ── */

export interface LanguageStat {
	language: string;
	bytes: number;
	percentage: number;
}

export interface GithubOverview {
	repoCount: number;
	totalStars: number;
	totalForks: number;
	languageStats: LanguageStat[];
}

const OVERVIEW_CACHE_TTL = 30 * 60 * 1000;

interface RepoBrief {
	fullName: string;
	owner: string;
	repo: string;
	stars: number;
	forks: number;
}

let overviewCache: { at: number; data: GithubOverview } | null = null;
const languageCache = new Map<
	string,
	{ at: number; data: Record<string, number> }
>();

async function mapWithConcurrency<T, R>(
	items: T[],
	limit: number,
	fn: (item: T) => Promise<R>,
): Promise<R[]> {
	const results: R[] = new Array(items.length);
	let cursor = 0;
	const workers = Array.from(
		{ length: Math.max(1, Math.min(limit, items.length)) },
		async () => {
			while (cursor < items.length) {
				const current = cursor;
				cursor += 1;
				results[current] = await fn(items[current]);
			}
		},
	);
	await Promise.all(workers);
	return results;
}

async function listAllRepos(): Promise<RepoBrief[]> {
	const identity = await resolveGithubIdentity();
	const collected = new Map<string, RepoBrief>();

	const collect = (
		fullName: string,
		owner: string,
		repo: string,
		stars: number,
		forks: number,
	) => {
		if (!collected.has(fullName)) {
			collected.set(fullName, { fullName, owner, repo, stars, forks });
		}
	};

	const collectRawRepos = (data: Array<Record<string, unknown>>) => {
		for (const raw of data) {
			if (raw.fork) continue;
			const owner = raw.owner as { login?: string } | undefined;
			const fullName = raw.full_name as string | undefined;
			const name = raw.name as string | undefined;
			if (!owner?.login || !fullName || !name) continue;
			collect(
				fullName,
				owner.login,
				name,
				typeof raw.stargazers_count === "number" ? raw.stargazers_count : 0,
				typeof raw.forks_count === "number" ? raw.forks_count : 0,
			);
		}
	};

	// 个人仓库：login 来自站点个人资料；认证失败时回退公开客户端
	for (let page = 1; page <= 5; page++) {
		const data = await safeCall<Array<Record<string, unknown>>>(
			async (client) => {
				const res = await client.rest.repos.listForUser({
					username: identity.login,
					per_page: 100,
					page,
					type: "owner",
					sort: "updated",
				});
				return res.data as unknown as Array<Record<string, unknown>>;
			},
			[],
			identity.login,
		);
		if (data.length === 0) break;
		collectRawRepos(data);
		if (data.length < 100) break;
	}

	// 组织仓库：组织列表来自公开作品集 owner；认证客户端可能被组织策略拒绝（403），失败则回退公开客户端。
	// MCP 请求上下文只使用当前请求的用户 Token 客户端（失败时回退公开客户端，不用站点 Token）。
	const requestAuth = getGithubRequestAuth();
	const orgClients: Octokit[] = requestAuth
		? requestAuth.token
			? [requestAuth.client, publicOctokit]
			: [publicOctokit]
		: GITHUB_ORG_TOKEN
			? [orgOctokit, publicOctokit]
			: [publicOctokit];
	for (const org of identity.orgs) {
		for (const client of orgClients) {
			let succeeded = false;
			try {
				for (let page = 1; page <= 3; page++) {
					const res = await client.rest.repos.listForOrg({
						org,
						per_page: 100,
						page,
						sort: "updated",
					});
					succeeded = true;
					collectRawRepos(
						res.data as unknown as Array<Record<string, unknown>>,
					);
					if (res.data.length < 100) break;
				}
				if (succeeded) break;
			} catch {
				// 尝试下一个 client（公开回退）
			}
		}
	}

	return [...collected.values()];
}

async function fetchRepoLanguages(
	owner: string,
	repo: string,
): Promise<Record<string, number>> {
	const bypassCache = isRequestScopedGithubCall();
	const key = `${owner}/${repo}`;
	const cached = languageCache.get(key);
	if (!bypassCache && cached && Date.now() - cached.at < OVERVIEW_CACHE_TTL) {
		return cached.data;
	}
	const data = await safeCall<Record<string, number>>(
		async (client) => {
			const res = await client.rest.repos.listLanguages({ owner, repo });
			return res.data;
		},
		{},
		owner,
	);
	if (!bypassCache && Object.keys(data).length > 0) {
		languageCache.set(key, { at: Date.now(), data });
	}
	return data;
}

/** 拉取个人 + 组织全部仓库，动态计算语言使用占比 */
export const getGithubOverview = createServerFn({ method: "GET" }).handler(
	async (): Promise<GithubOverview> => {
		const bypassCache = isRequestScopedGithubCall();
		if (
			!bypassCache &&
			overviewCache &&
			Date.now() - overviewCache.at < OVERVIEW_CACHE_TTL
		) {
			return overviewCache.data;
		}

		try {
			const repos = await listAllRepos();
			const languageMaps = await mapWithConcurrency(repos, 4, (item) =>
				fetchRepoLanguages(item.owner, item.repo),
			);

			const totals = new Map<string, number>();
			let totalBytes = 0;
			for (const map of languageMaps) {
				for (const [language, bytes] of Object.entries(map)) {
					if (typeof bytes !== "number" || bytes <= 0) continue;
					totals.set(language, (totals.get(language) ?? 0) + bytes);
					totalBytes += bytes;
				}
			}

			const languageStats: LanguageStat[] = [...totals.entries()]
				.map(([language, bytes]) => ({
					language,
					bytes,
					percentage: totalBytes > 0 ? (bytes / totalBytes) * 100 : 0,
				}))
				.sort((a, b) => b.bytes - a.bytes);

			const data: GithubOverview = {
				repoCount: repos.length,
				totalStars: repos.reduce((sum, item) => sum + item.stars, 0),
				totalForks: repos.reduce((sum, item) => sum + item.forks, 0),
				languageStats,
			};
			if (!bypassCache) overviewCache = { at: Date.now(), data };
			return data;
		} catch (error) {
			if (shouldSurfaceGithubError()) throw error;
			return { repoCount: 0, totalStars: 0, totalForks: 0, languageStats: [] };
		}
	},
);

/* ── README 文档（动态发现 README*.md 变体） ── */

export type ReadmeLang = "en" | "zh";

export interface ProjectReadme {
	filename: string;
	html: string;
}

export interface ProjectReadmeMeta {
	/** 默认 README（README.md 或首个非中文变体） */
	defaultFile: string | null;
	/** 中文 README（README.zh-CN.md / README-zh.md / README_zh.md ...） */
	zhFile: string | null;
}

/** 匹配 README.md / README-*.md / README.*.md / README_*.md 等变体 */
const README_PATTERN = /^readme(?:[._-].*)?\.md$/i;
const README_ZH_PATTERN = /(?:zh|cn)/i;

const README_CACHE_TTL = 15 * 60 * 1000;
const readmeMetaCache = new Map<
	string,
	{ at: number; data: ProjectReadmeMeta }
>();
const readmeRawCache = new Map<string, { at: number; data: string | null }>();
const readmeHtmlCache = new Map<
	string,
	{ at: number; data: ProjectReadme | null }
>();

/** 扫描仓库根目录，找出默认 README 与中文 README 的实际文件名 */
async function resolveReadmeFiles(
	owner: string,
	repo: string,
): Promise<ProjectReadmeMeta> {
	const bypassCache = isRequestScopedGithubCall();
	const key = `${owner}/${repo}`;
	const cached = readmeMetaCache.get(key);
	if (!bypassCache && cached && Date.now() - cached.at < README_CACHE_TTL) {
		return cached.data;
	}

	const names = await safeCall<string[]>(
		async (client) => {
			const res = await client.rest.repos.getContent({ owner, repo, path: "" });
			const data = res.data;
			if (!Array.isArray(data)) return [];
			return data
				.filter(
					(item) =>
						item.type === "file" &&
						typeof item.name === "string" &&
						README_PATTERN.test(item.name),
				)
				.map((item) => item.name);
		},
		[],
		owner,
	);

	const defaultFile =
		names.find((name) => name.toLowerCase() === "readme.md") ??
		names.find((name) => !README_ZH_PATTERN.test(name)) ??
		names[0] ??
		null;
	const zhFile = names.find((name) => README_ZH_PATTERN.test(name)) ?? null;

	const result: ProjectReadmeMeta = { defaultFile, zhFile };
	if (!bypassCache) readmeMetaCache.set(key, { at: Date.now(), data: result });
	return result;
}

async function fetchReadmeRaw(
	owner: string,
	repo: string,
	filename: string,
): Promise<string | null> {
	const bypassCache = isRequestScopedGithubCall();
	const key = `${owner}/${repo}/${filename}`;
	const cached = readmeRawCache.get(key);
	if (!bypassCache && cached && Date.now() - cached.at < README_CACHE_TTL) {
		return cached.data;
	}

	const data = await safeCall<string | null>(
		async (client) => {
			const res = await client.rest.repos.getContent({
				owner,
				repo,
				path: filename,
			});
			const content = res.data;
			if (
				Array.isArray(content) ||
				!("content" in content) ||
				typeof content.content !== "string"
			) {
				return null;
			}
			return Buffer.from(content.content, "base64").toString("utf-8");
		},
		null,
		owner,
	);

	if (!bypassCache) readmeRawCache.set(key, { at: Date.now(), data });
	return data;
}

export const getProjectReadme = createServerFn({ method: "GET" })
	.validator(
		(data: unknown): { owner: string; repo: string; lang: ReadmeLang } => {
			const base = validateRepoTarget(
				typeof data === "object" && data !== null ? data : {},
			);
			const lang = (data as { lang?: unknown }).lang;
			if (lang !== "en" && lang !== "zh") {
				throw new Error("invalid lang");
			}
			return { owner: base.owner, repo: base.repo, lang };
		},
	)
	.handler(async (ctx): Promise<ProjectReadme | null> => {
		const { owner, repo, lang } = ctx.data;
		const meta = await resolveReadmeFiles(owner, repo);
		const filename = lang === "zh" ? meta.zhFile : meta.defaultFile;
		if (!filename) return null;

		const bypassCache = isRequestScopedGithubCall();
		const cacheKey = `${owner}/${repo}/${filename}`;
		const cached = readmeHtmlCache.get(cacheKey);
		if (!bypassCache && cached && Date.now() - cached.at < README_CACHE_TTL) {
			return cached.data;
		}

		const raw = await fetchReadmeRaw(owner, repo, filename);
		if (!raw) {
			if (!bypassCache) {
				readmeHtmlCache.set(cacheKey, { at: Date.now(), data: null });
			}
			return null;
		}
		const { html } = await renderMarkdownForActor(raw, ANONYMOUS_ACTOR);
		const result: ProjectReadme = { filename, html };
		if (!bypassCache) {
			readmeHtmlCache.set(cacheKey, { at: Date.now(), data: result });
		}
		return result;
	});

/** 检查仓库存在哪些 README 变体，用于详情页 tab 显隐与标签名 */
export const getProjectReadmeMeta = createServerFn({ method: "GET" })
	.validator(validateRepoTarget)
	.handler(async (ctx): Promise<ProjectReadmeMeta> => {
		const { owner, repo } = ctx.data;
		return resolveReadmeFiles(owner, repo);
	});

/* ── 代码浏览器（目录列表 / 文件内容） ── */

export interface RepoTreeItem {
	name: string;
	path: string;
	type: "file" | "dir";
	size: number;
	commitMessage: string;
	commitDate: string;
}

export interface RepoDirView {
	kind: "dir";
	path: string;
	items: RepoTreeItem[];
}

export interface RepoFileView {
	kind: "file";
	path: string;
	name: string;
	size: number;
	language: string;
	binary: boolean;
	truncated: boolean;
	html: string | null;
}

export type RepoCodeView = RepoDirView | RepoFileView;

const LANG_BY_EXT: Record<string, string> = {
	ts: "typescript",
	tsx: "tsx",
	js: "javascript",
	jsx: "jsx",
	mjs: "javascript",
	cjs: "javascript",
	json: "json",
	md: "markdown",
	mdx: "mdx",
	css: "css",
	scss: "scss",
	less: "less",
	html: "html",
	vue: "vue",
	svelte: "svelte",
	rs: "rust",
	py: "python",
	go: "go",
	java: "java",
	kt: "kotlin",
	swift: "swift",
	c: "c",
	h: "c",
	cpp: "cpp",
	cc: "cpp",
	hpp: "cpp",
	cs: "csharp",
	sh: "bash",
	bash: "bash",
	zsh: "bash",
	yml: "yaml",
	yaml: "yaml",
	toml: "toml",
	ini: "ini",
	xml: "xml",
	sql: "sql",
	php: "php",
	rb: "ruby",
	lua: "lua",
	dart: "dart",
	graphql: "graphql",
	proto: "protobuf",
	txt: "text",
};

function detectLanguage(name: string): string {
	const lower = name.toLowerCase();
	if (lower === "dockerfile") return "dockerfile";
	if (lower === "makefile") return "makefile";
	const parts = lower.split(".");
	for (let i = 1; i < parts.length; i++) {
		const ext = parts.slice(i).join(".");
		const lang = LANG_BY_EXT[ext];
		if (lang) return lang;
	}
	return "text";
}

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;");
}

const CODE_CACHE_TTL = 5 * 60 * 1000;
const pathCommitCache = new Map<
	string,
	{ at: number; data: { message: string; date: string } | null }
>();
const codeViewCache = new Map<
	string,
	{ at: number; data: RepoCodeView | null }
>();

async function fetchPathLastCommit(
	owner: string,
	repo: string,
	path: string,
): Promise<{ message: string; date: string } | null> {
	const bypassCache = isRequestScopedGithubCall();
	const key = `${owner}/${repo}/${path}`;
	const cached = pathCommitCache.get(key);
	if (!bypassCache && cached && Date.now() - cached.at < CODE_CACHE_TTL) {
		return cached.data;
	}

	const data = await safeCall<{ message: string; date: string } | null>(
		async (client) => {
			const res = await client.rest.repos.listCommits({
				owner,
				repo,
				path,
				per_page: 1,
			});
			const commit = res.data[0];
			if (!commit) return null;
			return {
				message: commit.commit.message.split("\n")[0] ?? "",
				date: commit.commit.author?.date ?? commit.commit.committer?.date ?? "",
			};
		},
		null,
		owner,
	);

	if (!bypassCache) pathCommitCache.set(key, { at: Date.now(), data });
	return data;
}

export const getProjectCode = createServerFn({ method: "GET" })
	.validator((data: unknown) => {
		const base = validateRepoTarget(
			typeof data === "object" && data !== null ? data : {},
		);
		const rawPath = (data as { path?: unknown }).path;
		const path =
			typeof rawPath === "string"
				? rawPath.trim().replace(/^\/+|\/+$/g, "")
				: "";
		if (path.length > 300 || path.split("/").includes("..")) {
			throw new Error("invalid path");
		}
		return { owner: base.owner, repo: base.repo, path };
	})
	.handler(async (ctx): Promise<RepoCodeView | null> => {
		const { owner, repo, path } = ctx.data;
		const bypassCache = isRequestScopedGithubCall();
		const cacheKey = `${owner}/${repo}/${path}`;
		const cached = codeViewCache.get(cacheKey);
		if (!bypassCache && cached && Date.now() - cached.at < CODE_CACHE_TTL) {
			return cached.data;
		}

		const result = await safeCall<RepoCodeView | null>(
			async (client) => {
				const res = await client.rest.repos.getContent({
					owner,
					repo,
					path,
				});
				const raw: unknown = res.data;

				if (Array.isArray(raw)) {
					const entries = raw
						.flatMap((item) => {
							if (typeof item !== "object" || item === null) return [];
							const record = item as {
								type?: unknown;
								name?: unknown;
								path?: unknown;
								size?: unknown;
							};
							if (record.type !== "file" && record.type !== "dir") return [];
							const name = typeof record.name === "string" ? record.name : "";
							if (!name) return [];
							return [
								{
									name,
									path: typeof record.path === "string" ? record.path : name,
									type: record.type as "file" | "dir",
									size: typeof record.size === "number" ? record.size : 0,
								},
							];
						})
						.sort((a, b) => {
							if (a.type !== b.type) return a.type === "dir" ? -1 : 1;
							return a.name.localeCompare(b.name);
						});

					const limited = entries.slice(0, 100);
					const commits = await mapWithConcurrency(limited, 4, (entry) =>
						fetchPathLastCommit(owner, repo, entry.path),
					);
					const items: RepoTreeItem[] = limited.map((entry, index) => ({
						...entry,
						commitMessage: commits[index]?.message ?? "",
						commitDate: commits[index]?.date ?? "",
					}));
					return { kind: "dir", path, items } satisfies RepoDirView;
				}

				if (typeof raw === "object" && raw !== null) {
					const record = raw as {
						type?: unknown;
						name?: unknown;
						size?: unknown;
						content?: unknown;
					};
					if (record.type === "file") {
						const name =
							typeof record.name === "string"
								? record.name
								: (path.split("/").pop() ?? "");
						const size = typeof record.size === "number" ? record.size : 0;
						const truncated = size > 300_000;
						const language = detectLanguage(name);
						let binary = false;
						let html: string | null = null;

						if (!truncated && typeof record.content === "string") {
							const buffer = Buffer.from(record.content, "base64");
							binary = buffer.includes(0);
							if (!binary) {
								const text = buffer.toString("utf-8");
								try {
									const { codeToHtml } = await import("shiki");
									html = await codeToHtml(text, {
										lang: language,
										theme: "poimandres",
									});
								} catch {
									try {
										const { codeToHtml } = await import("shiki");
										html = await codeToHtml(text, {
											lang: "text",
											theme: "poimandres",
										});
									} catch {
										html = `<pre><code>${escapeHtml(text)}</code></pre>`;
									}
								}
							}
						}

						return {
							kind: "file",
							path,
							name,
							size,
							language,
							binary,
							truncated,
							html,
						} satisfies RepoFileView;
					}
				}

				return null;
			},
			null,
			owner,
		);

		if (!bypassCache)
			codeViewCache.set(cacheKey, { at: Date.now(), data: result });
		return result;
	});
