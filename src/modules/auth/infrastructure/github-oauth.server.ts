import { Octokit } from "@octokit/rest";
import type { SessionUser } from "#/modules/auth/infrastructure/session.server";

export interface GithubOAuthConfig {
	clientId: string;
	clientSecret: string;
	redirectUri: string;
}

export function getRequestOrigin(request: Request): string {
	const url = new URL(request.url);
	const proto =
		request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
		url.protocol.replace(":", "");
	const host =
		request.headers.get("x-forwarded-host")?.split(",")[0]?.trim() ||
		request.headers.get("host") ||
		url.host;
	return `${proto}://${host}`;
}

export function getGithubOAuthConfig(
	request: Request,
): GithubOAuthConfig | null {
	const clientId = process.env.GITHUB_OAUTH_CLIENT_ID?.trim();
	const clientSecret = process.env.GITHUB_OAUTH_CLIENT_SECRET?.trim();
	if (!clientId || !clientSecret) return null;
	const redirectUri =
		process.env.GITHUB_OAUTH_REDIRECT_URI?.trim() ||
		`${getRequestOrigin(request)}/api/auth/github`;
	return { clientId, clientSecret, redirectUri };
}

export function buildGithubAuthorizeUrl(
	config: GithubOAuthConfig,
	state: string,
): string {
	const url = new URL("https://github.com/login/oauth/authorize");
	url.searchParams.set("client_id", config.clientId);
	url.searchParams.set("redirect_uri", config.redirectUri);
	url.searchParams.set("scope", "read:user user:email");
	url.searchParams.set("state", state);
	url.searchParams.set("allow_signup", "true");
	return url.toString();
}

function getErrorStatus(error: unknown): number | undefined {
	return typeof error === "object" && error !== null && "status" in error
		? ((error as { status?: unknown }).status as number | undefined)
		: undefined;
}

/**
 * OAuth code 换 access token：
 * 使用 @octokit/rest 的 request（baseUrl 指向 github.com），
 * User-Agent 由 Octokit 库自动生成，无需手写模拟 UA。
 */
export async function exchangeGithubCode(
	config: GithubOAuthConfig,
	code: string,
): Promise<string> {
	const octokit = new Octokit({ baseUrl: "https://github.com" });
	try {
		const response = await octokit.request("POST /login/oauth/access_token", {
			headers: {
				Accept: "application/json",
				"Content-Type": "application/json",
			},
			client_id: config.clientId,
			client_secret: config.clientSecret,
			code,
			redirect_uri: config.redirectUri,
		});
		const data = response.data as {
			access_token?: string;
			error?: string;
			error_description?: string;
		};
		if (!data.access_token) {
			throw new Error(
				data.error_description || data.error || "GitHub token exchange failed",
			);
		}
		return data.access_token;
	} catch (error) {
		if (error instanceof Error) {
			const status = getErrorStatus(error);
			throw new Error(
				`GitHub token exchange failed${status ? `: ${status}` : `: ${error.message}`}`,
			);
		}
		throw new Error("GitHub token exchange failed");
	}
}

interface GithubEmail {
	email: string;
	primary?: boolean;
	verified?: boolean;
}

async function fetchGithubPrimaryEmail(
	octokit: Octokit,
): Promise<string | null> {
	try {
		const { data } = await octokit.rest.users.listEmailsForAuthenticatedUser();
		if (!Array.isArray(data)) return null;
		const emails = data as GithubEmail[];
		const primary = emails.find((item) => item.primary && item.verified);
		if (primary?.email) return primary.email;
		return emails.find((item) => item.verified && item.email)?.email ?? null;
	} catch {
		return null;
	}
}

export async function fetchGithubSessionUser(
	accessToken: string,
): Promise<SessionUser> {
	const octokit = new Octokit({ auth: accessToken });
	let profile: Awaited<
		ReturnType<typeof octokit.rest.users.getAuthenticated>
	>["data"];
	try {
		const response = await octokit.rest.users.getAuthenticated();
		profile = response.data;
	} catch (error) {
		const status = getErrorStatus(error);
		throw new Error(`GitHub user fetch failed${status ? `: ${status}` : ""}`);
	}
	if (!profile?.id || !profile.login) {
		throw new Error("GitHub user profile is incomplete");
	}
	const email =
		profile.email || (await fetchGithubPrimaryEmail(octokit)) || null;
	return {
		id: String(profile.id),
		login: profile.login,
		name: profile.name?.trim() || profile.login,
		email,
		avatarUrl: profile.avatar_url || null,
	};
}
