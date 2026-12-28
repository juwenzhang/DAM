import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import {
	OAUTH_STATE_COOKIE_NAME,
	SESSION_COOKIE_NAME,
	SESSION_MAX_AGE_SECONDS,
} from "@dam/contracts/auth/session";

export {
	OAUTH_STATE_COOKIE_NAME,
	SESSION_COOKIE_NAME,
	SESSION_MAX_AGE_SECONDS,
};
const OAUTH_STATE_MAX_AGE_SECONDS = 60 * 10;

export interface SessionUser {
	id: string;
	login: string;
	name: string;
	email: string | null;
	avatarUrl: string | null;
}

interface SessionPayload extends SessionUser {
	v: 1;
	iat: number;
	exp: number;
}

interface OAuthStatePayload {
	v: 1;
	kind: "oauth_state";
	state: string;
	redirect: string;
	iat: number;
	exp: number;
}

function getSessionSecret(): string | null {
	const secret =
		process.env.AUTH_SESSION_SECRET?.trim() ||
		process.env.GITHUB_OAUTH_CLIENT_SECRET?.trim();
	return secret || null;
}

function encodeBase64Url(value: string): string {
	return Buffer.from(value, "utf8").toString("base64url");
}

function decodeBase64Url(value: string): string {
	return Buffer.from(value, "base64url").toString("utf8");
}

function signPayload(encoded: string, secret: string): string {
	return createHmac("sha256", secret).update(encoded).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
	const leftBuffer = Buffer.from(left, "utf8");
	const rightBuffer = Buffer.from(right, "utf8");
	return (
		leftBuffer.length === rightBuffer.length &&
		timingSafeEqual(leftBuffer, rightBuffer)
	);
}

function createSignedToken(payload: unknown): string {
	const secret = getSessionSecret();
	if (!secret) {
		throw new Error("AUTH_SESSION_SECRET 未配置");
	}
	const encoded = encodeBase64Url(JSON.stringify(payload));
	return `${encoded}.${signPayload(encoded, secret)}`;
}

function verifySignedToken<T>(token: string | null | undefined): T | null {
	if (!token) return null;
	const secret = getSessionSecret();
	if (!secret) return null;

	const [encoded, signature, extra] = token.split(".");
	if (!encoded || !signature || extra !== undefined) return null;
	if (!safeEqual(signature, signPayload(encoded, secret))) return null;

	try {
		const payload = JSON.parse(decodeBase64Url(encoded)) as T & {
			exp?: unknown;
		};
		if (typeof payload?.exp !== "number") return null;
		if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
		return payload;
	} catch {
		return null;
	}
}

export function sanitizeRedirectPath(value: unknown): string {
	if (typeof value !== "string") return "/";
	const trimmed = value.trim();
	if (
		!trimmed.startsWith("/") ||
		trimmed.startsWith("//") ||
		trimmed.startsWith("/\\")
	) {
		return "/";
	}
	for (const char of trimmed) {
		const code = char.charCodeAt(0);
		if (code <= 0x1f || code === 0x7f) return "/";
	}
	return trimmed;
}

export function createSessionToken(user: SessionUser): string {
	const now = Math.floor(Date.now() / 1000);
	const payload: SessionPayload = {
		v: 1,
		...user,
		iat: now,
		exp: now + SESSION_MAX_AGE_SECONDS,
	};
	return createSignedToken(payload);
}

export function verifySessionToken(
	token: string | null | undefined,
): SessionUser | null {
	const payload = verifySignedToken<SessionPayload>(token);
	if (
		!payload ||
		payload.v !== 1 ||
		typeof payload.id !== "string" ||
		typeof payload.login !== "string" ||
		typeof payload.name !== "string"
	) {
		return null;
	}
	return {
		id: payload.id,
		login: payload.login,
		name: payload.name,
		email: typeof payload.email === "string" ? payload.email : null,
		avatarUrl: typeof payload.avatarUrl === "string" ? payload.avatarUrl : null,
	};
}

export function createOAuthState(redirect: string): {
	state: string;
	cookieValue: string;
} {
	const state = randomBytes(24).toString("base64url");
	const now = Math.floor(Date.now() / 1000);
	const payload: OAuthStatePayload = {
		v: 1,
		kind: "oauth_state",
		state,
		redirect: sanitizeRedirectPath(redirect),
		iat: now,
		exp: now + OAUTH_STATE_MAX_AGE_SECONDS,
	};
	return { state, cookieValue: createSignedToken(payload) };
}

export function verifyOAuthState(
	cookieValue: string | null | undefined,
	state: string | null | undefined,
): { redirect: string } | null {
	if (!cookieValue || !state) return null;
	const payload = verifySignedToken<OAuthStatePayload>(cookieValue);
	if (
		!payload ||
		payload.v !== 1 ||
		payload.kind !== "oauth_state" ||
		typeof payload.state !== "string" ||
		typeof payload.redirect !== "string"
	) {
		return null;
	}
	if (!safeEqual(payload.state, state)) return null;
	return { redirect: sanitizeRedirectPath(payload.redirect) };
}

export function parseCookieHeader(
	header: string | null | undefined,
): Record<string, string> {
	const cookies: Record<string, string> = {};
	if (!header) return cookies;
	for (const part of header.split(";")) {
		const index = part.indexOf("=");
		if (index === -1) continue;
		const name = part.slice(0, index).trim();
		const value = part.slice(index + 1).trim();
		if (!name) continue;
		try {
			cookies[name] = decodeURIComponent(value);
		} catch {
			cookies[name] = value;
		}
	}
	return cookies;
}

export function isSecureRequest(request: Request): boolean {
	const url = new URL(request.url);
	const forwardedProto = request.headers
		.get("x-forwarded-proto")
		?.split(",")[0]
		?.trim();
	return url.protocol === "https:" || forwardedProto === "https";
}

export function buildCookie(
	name: string,
	value: string,
	maxAgeSeconds: number,
	secure: boolean,
): string {
	const parts = [
		`${name}=${value}`,
		"Path=/",
		"HttpOnly",
		"SameSite=Lax",
		`Max-Age=${maxAgeSeconds}`,
	];
	if (secure) parts.push("Secure");
	return parts.join("; ");
}

export function clearCookie(name: string, secure: boolean): string {
	const parts = [`${name}=`, "Path=/", "HttpOnly", "SameSite=Lax", "Max-Age=0"];
	if (secure) parts.push("Secure");
	return parts.join("; ");
}

export function getOAuthStateCookieMaxAge(): number {
	return OAUTH_STATE_MAX_AGE_SECONDS;
}
