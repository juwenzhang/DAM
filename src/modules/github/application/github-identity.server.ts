import { getPublicProjects } from "#/modules/projects/application/project.service.server";
import { getSiteProfile } from "#/modules/site/application/site-content.service.server";
import type { SiteProfileData } from "#/modules/site/domain/profile";

const SAFE_LOGIN = /^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/;
const DEFAULT_GITHUB_LOGIN = "juwenzhang";
const IDENTITY_CACHE_TTL = 5 * 60 * 1000;

export interface GithubIdentity {
	/** 个人 GitHub login，来自站点个人资料的 github URL / handle */
	login: string;
	/** 作品集中除个人账号外的 owner / org，如 lhx-space */
	orgs: string[];
}

let identityCache: { at: number; data: GithubIdentity } | null = null;

export function clearGithubIdentityCache(): void {
	identityCache = null;
}

function parseGithubLogin(value: string | undefined | null): string | null {
	const trimmed = value?.trim();
	if (!trimmed) return null;
	const urlMatch = trimmed.match(
		/github\.com\/([A-Za-z0-9][A-Za-z0-9-]{0,38})/i,
	);
	const candidate = urlMatch?.[1] ?? trimmed.replace(/^@/, "").split("/")[0];
	return candidate && SAFE_LOGIN.test(candidate) ? candidate : null;
}

function resolveLogin(profile: SiteProfileData | null): string {
	return (
		parseGithubLogin(profile?.github) ??
		parseGithubLogin(profile?.handle) ??
		DEFAULT_GITHUB_LOGIN
	);
}

/**
 * 动态解析 GitHub 身份：
 * 个人 login 取站点个人资料中的 github URL（其次 handle，最后 fallback）；
 * 组织列表取公开作品集中除个人账号外的 owner，避免代码里硬编码账号 / 组织。
 */
export async function getGithubIdentity(): Promise<GithubIdentity> {
	if (identityCache && Date.now() - identityCache.at < IDENTITY_CACHE_TTL) {
		return identityCache.data;
	}

	const [profileResult, projectsResult] = await Promise.allSettled([
		getSiteProfile(),
		getPublicProjects(),
	]);
	const profile =
		profileResult.status === "fulfilled" ? profileResult.value : null;
	const projects =
		projectsResult.status === "fulfilled" ? projectsResult.value : [];

	const login = resolveLogin(profile);
	const seen = new Set<string>([login.toLowerCase()]);
	const orgs: string[] = [];
	for (const project of projects) {
		const owner = project.owner?.trim();
		if (!owner || !SAFE_LOGIN.test(owner)) continue;
		const key = owner.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		orgs.push(owner);
	}

	const data: GithubIdentity = { login, orgs };
	identityCache = { at: Date.now(), data };
	return data;
}
