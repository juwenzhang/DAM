import { createFileRoute } from "@tanstack/react-router";
import {
	buildGithubAuthorizeUrl,
	exchangeGithubCode,
	fetchGithubSessionUser,
	getGithubOAuthConfig,
} from "#/modules/auth/infrastructure/github-oauth.server";
import {
	buildCookie,
	clearCookie,
	createOAuthState,
	createSessionToken,
	getOAuthStateCookieMaxAge,
	isSecureRequest,
	OAUTH_STATE_COOKIE_NAME,
	parseCookieHeader,
	SESSION_COOKIE_NAME,
	SESSION_MAX_AGE_SECONDS,
	sanitizeRedirectPath,
	verifyOAuthState,
} from "#/modules/auth/infrastructure/session.server";

function redirectResponse(location: string, cookies: string[] = []): Response {
	const headers = new Headers({
		Location: location,
		"Cache-Control": "no-store",
	});
	for (const cookie of cookies) {
		headers.append("Set-Cookie", cookie);
	}
	return new Response(null, { status: 302, headers });
}

function signInErrorLocation(code: string, redirect?: string | null): string {
	const params = new URLSearchParams({ error: code });
	const safeRedirect = sanitizeRedirectPath(redirect);
	if (safeRedirect !== "/") {
		params.set("redirect", safeRedirect);
	}
	return `/sign-in?${params.toString()}`;
}

function handleGithubStart(request: Request, url: URL): Response {
	const redirect = sanitizeRedirectPath(
		url.searchParams.get("redirect") ?? "/",
	);
	const config = getGithubOAuthConfig(request);
	if (!config) {
		return redirectResponse(signInErrorLocation("not_configured", redirect));
	}

	let oauthState: { state: string; cookieValue: string };
	try {
		oauthState = createOAuthState(redirect);
	} catch {
		return redirectResponse(signInErrorLocation("not_configured", redirect));
	}

	const secure = isSecureRequest(request);
	return redirectResponse(buildGithubAuthorizeUrl(config, oauthState.state), [
		buildCookie(
			OAUTH_STATE_COOKIE_NAME,
			oauthState.cookieValue,
			getOAuthStateCookieMaxAge(),
			secure,
		),
	]);
}

async function handleGithubCallback(
	request: Request,
	url: URL,
): Promise<Response> {
	const secure = isSecureRequest(request);
	const cookies = parseCookieHeader(request.headers.get("cookie"));
	const clearStateCookie = clearCookie(OAUTH_STATE_COOKIE_NAME, secure);

	if (url.searchParams.has("error")) {
		return redirectResponse(signInErrorLocation("oauth_cancelled"), [
			clearStateCookie,
		]);
	}

	const code = url.searchParams.get("code");
	const state = url.searchParams.get("state");
	const verifiedState = verifyOAuthState(
		cookies[OAUTH_STATE_COOKIE_NAME],
		state,
	);
	if (!verifiedState) {
		return redirectResponse(signInErrorLocation("state_mismatch"), [
			clearStateCookie,
		]);
	}
	if (!code) {
		return redirectResponse(
			signInErrorLocation("missing_code", verifiedState.redirect),
			[clearStateCookie],
		);
	}

	const config = getGithubOAuthConfig(request);
	if (!config) {
		return redirectResponse(
			signInErrorLocation("not_configured", verifiedState.redirect),
			[clearStateCookie],
		);
	}

	try {
		const accessToken = await exchangeGithubCode(config, code);
		const githubUser = await fetchGithubSessionUser(accessToken);
		try {
			const { upsertSiteUserFromSession } = await import(
				"#/modules/users/infrastructure/users.server"
			);
			const { user, created } = await upsertSiteUserFromSession(githubUser);
			if (created) {
				const { notifyUserRegistered } = await import(
					"#/modules/notifications/application/notification.service.server"
				);
				await notifyUserRegistered(user).catch((error) => {
					console.warn(
						"[auth] 创建注册欢迎通知失败：",
						error instanceof Error ? error.message : error,
					);
				});
			}
		} catch (error) {
			console.warn(
				"[auth] 同步站点用户失败：",
				error instanceof Error ? error.message : error,
			);
		}
		const sessionToken = createSessionToken(githubUser);
		return redirectResponse(verifiedState.redirect, [
			buildCookie(
				SESSION_COOKIE_NAME,
				sessionToken,
				SESSION_MAX_AGE_SECONDS,
				secure,
			),
			clearStateCookie,
		]);
	} catch (error) {
		console.warn(
			"[auth] GitHub OAuth 回调失败：",
			error instanceof Error ? error.message : error,
		);
		return redirectResponse(
			signInErrorLocation("oauth_failed", verifiedState.redirect),
			[clearStateCookie],
		);
	}
}

export const Route = createFileRoute("/api/auth/github")({
	server: {
		handlers: {
			GET: ({ request }) => {
				const url = new URL(request.url);
				const isCallback =
					url.searchParams.has("code") ||
					url.searchParams.has("state") ||
					url.searchParams.has("error");
				return isCallback
					? handleGithubCallback(request, url)
					: handleGithubStart(request, url);
			},
		},
	},
});
