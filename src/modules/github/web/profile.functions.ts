import { Octokit } from "@octokit/rest";
import { createServerFn } from "@tanstack/react-start";

/**
 * GitHub 数据一律经 Server Functions 代理（CLAUDE.md 架构规则）。
 * GitHub API 使用 Octokit 标准客户端（UA / 速率限制 / 错误处理由库负责）。
 * 外部接口失败时返回 null，UI 降级为空状态/静态兜底，绝不整页崩溃。
 */

async function resolveGithubLogin(): Promise<string> {
	const { getGithubIdentity } = await import(
		"#/modules/github/application/github-identity.server"
	);
	const { login } = await getGithubIdentity();
	return login;
}

export interface GithubProfile {
	login: string;
	name: string;
	avatarUrl: string;
	htmlUrl: string;
	publicRepos: number;
	followers: number;
	following: number;
	createdAt: string;
}

export interface ContributionDay {
	date: string;
	count: number;
	level: number;
}

export interface RepoActivity {
	name: string;
	url: string;
	count: number;
}

export interface GithubActivity {
	repos: RepoActivity[];
	orgs: string[];
}

export const getGithubProfile = createServerFn({ method: "GET" }).handler(
	async (): Promise<GithubProfile | null> => {
		try {
			const login = await resolveGithubLogin();
			const octokit = new Octokit();
			const { data } = await octokit.rest.users.getByUsername({
				username: login,
			});
			return {
				login: data.login,
				name: data.name ?? data.login,
				avatarUrl: data.avatar_url ?? "",
				htmlUrl: data.html_url,
				publicRepos: data.public_repos ?? 0,
				followers: data.followers ?? 0,
				following: data.following ?? 0,
				createdAt: data.created_at ?? "",
			};
		} catch {
			return null;
		}
	},
);

export const getGithubContributions = createServerFn({ method: "GET" })
	.validator((data: unknown) => {
		return typeof data === "string" && /^\d{4}$/.test(data) ? data : "last";
	})
	.handler(async (ctx): Promise<ContributionDay[] | null> => {
		try {
			const login = await resolveGithubLogin();
			const res = await fetch(
				`https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(login)}?y=${ctx.data}`,
			);
			if (!res.ok) return null;
			const payload = (await res.json()) as Record<string, unknown>;
			const days = Array.isArray(payload.days)
				? payload.days
				: Array.isArray(payload.contributions)
					? payload.contributions
					: null;
			if (!days) return null;
			return days as ContributionDay[];
		} catch {
			return null;
		}
	});

/** 最近公开事件聚合：贡献过的仓库与组织（官方 events API） */
export const getGithubActivity = createServerFn({ method: "GET" }).handler(
	async (): Promise<GithubActivity | null> => {
		try {
			const login = await resolveGithubLogin();
			const octokit = new Octokit();
			const { data: events } =
				await octokit.rest.activity.listPublicEventsForUser({
					username: login,
					per_page: 50,
				});

			const repoCounts = new Map<string, number>();
			const orgs = new Set<string>();

			for (const event of events) {
				const repoName = event.repo?.name;
				if (!repoName) continue;
				repoCounts.set(repoName, (repoCounts.get(repoName) ?? 0) + 1);
				const owner = repoName.split("/")[0];
				if (owner) orgs.add(owner);
			}

			const repos = [...repoCounts.entries()]
				.sort((a, b) => b[1] - a[1])
				.slice(0, 6)
				.map(([name, count]) => ({
					name,
					url: `https://github.com/${name}`,
					count,
				}));

			return { repos, orgs: [...orgs].slice(0, 6) };
		} catch {
			return null;
		}
	},
);
