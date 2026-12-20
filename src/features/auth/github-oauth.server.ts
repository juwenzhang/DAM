import type { SessionUser } from "./session.server";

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

export async function exchangeGithubCode(
	config: GithubOAuthConfig,
	code: string,
): Promise<string> {
	const response = await fetch("https://github.com/login/oauth/access_token", {
		method: "POST",
		headers: {
			Accept: "application/json",
			"Content-Type": "application/json",
			"User-Agent": "DAM",
		},
		body: JSON.stringify({
			client_id: config.clientId,
			client_secret: config.clientSecret,
			code,
			redirect_uri: config.redirectUri,
		}),
	});
	if (!response.ok) {
		throw new Error(`GitHub token exchange failed: ${response.status}`);
	}
	const data = (await response.json()) as {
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
}

interface GithubProfile {
	id: number;
	login: string;
	name?: string | null;
	email?: string | null;
	avatar_url?: string | null;
}

interface GithubEmail {
	email: string;
	primary?: boolean;
	verified?: boolean;
}

async function fetchGithubPrimaryEmail(
	accessToken: string,
): Promise<string | null> {
	try {
		const response = await fetch("https://api.github.com/user/emails", {
			headers: {
				Authorization: `Bearer ${accessToken}`,
				Accept: "application/vnd.github+json",
				"User-Agent": "DAM",
			},
		});
		if (!response.ok) return null;
		const emails = (await response.json()) as GithubEmail[];
		if (!Array.isArray(emails)) return null;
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
	const response = await fetch("https://api.github.com/user", {
		headers: {
			Authorization: `Bearer ${accessToken}`,
			Accept: "application/vnd.github+json",
			"User-Agent": "DAM",
		},
	});
	if (!response.ok) {
		throw new Error(`GitHub user fetch failed: ${response.status}`);
	}
	const profile = (await response.json()) as GithubProfile;
	if (!profile?.id || !profile.login) {
		throw new Error("GitHub user profile is incomplete");
	}
	const email =
		profile.email || (await fetchGithubPrimaryEmail(accessToken)) || null;
	return {
		id: String(profile.id),
		login: profile.login,
		name: profile.name?.trim() || profile.login,
		email,
		avatarUrl: profile.avatar_url || null,
	};
}
