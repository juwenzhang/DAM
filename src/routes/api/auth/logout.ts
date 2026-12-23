import { createFileRoute } from "@tanstack/react-router";
import {
	clearCookie,
	isSecureRequest,
	SESSION_COOKIE_NAME,
	sanitizeRedirectPath,
} from "#/modules/auth/infrastructure/session.server";

function handleLogout(request: Request): Response {
	const url = new URL(request.url);
	const redirect = sanitizeRedirectPath(
		url.searchParams.get("redirect") ?? "/",
	);
	const headers = new Headers({
		Location: redirect,
		"Cache-Control": "no-store",
	});
	headers.append(
		"Set-Cookie",
		clearCookie(SESSION_COOKIE_NAME, isSecureRequest(request)),
	);
	return new Response(null, { status: 303, headers });
}

export const Route = createFileRoute("/api/auth/logout")({
	server: {
		handlers: {
			GET: ({ request }) => handleLogout(request),
			POST: ({ request }) => handleLogout(request),
		},
	},
});
