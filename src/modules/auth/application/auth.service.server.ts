import { getRequest } from "@tanstack/react-start/server";
import type { Viewer } from "#/modules/auth/contracts/viewer";
import {
	parseCookieHeader,
	SESSION_COOKIE_NAME,
	verifySessionToken,
} from "#/modules/auth/infrastructure/session.server";

/**
 * 站点所有者识别：
 * GitHub: juwenzhang
 * 邮箱: juwenzhangjzh@gmail.com
 * 可用环境变量 OWNER_EMAILS / OWNER_GITHUB_USERNAMES（逗号分隔）追加。
 */
const DEFAULT_OWNER_EMAILS = ["juwenzhangjzh@gmail.com"];
const DEFAULT_OWNER_GITHUB = ["juwenzhang"];

function csvEnv(name: string): string[] {
	return (process.env[name] || "")
		.split(",")
		.map((item) => item.trim().toLowerCase())
		.filter(Boolean);
}

export function getOwnerEmails(): string[] {
	return [...DEFAULT_OWNER_EMAILS, ...csvEnv("OWNER_EMAILS")].map((item) =>
		item.toLowerCase(),
	);
}

export function getOwnerGithubUsernames(): string[] {
	return [...DEFAULT_OWNER_GITHUB, ...csvEnv("OWNER_GITHUB_USERNAMES")].map(
		(item) => item.toLowerCase(),
	);
}

const ANONYMOUS_VIEWER: Viewer = {
	signedIn: false,
	isOwner: false,
	isPrimaryOwner: false,
	userId: null,
	login: null,
	name: null,
	email: null,
	imageUrl: null,
};

export function isOwnerIdentity(identity: {
	emails?: Array<string | null | undefined>;
	usernames?: Array<string | null | undefined>;
}): boolean {
	const ownerEmails = new Set(getOwnerEmails());
	const ownerUsernames = new Set(getOwnerGithubUsernames());
	const emails = (identity.emails || [])
		.filter((value): value is string => Boolean(value))
		.map((value) => value.toLowerCase());
	const usernames = (identity.usernames || [])
		.filter((value): value is string => Boolean(value))
		.map((value) => value.toLowerCase());
	return (
		emails.some((email) => ownerEmails.has(email)) ||
		usernames.some((username) => ownerUsernames.has(username))
	);
}

export function getViewerFromCookieHeader(
	cookieHeader: string | null | undefined,
): Viewer {
	try {
		const cookies = parseCookieHeader(cookieHeader);
		const session = verifySessionToken(cookies[SESSION_COOKIE_NAME]);
		if (!session) return ANONYMOUS_VIEWER;

		const owner = isOwnerIdentity({
			emails: session.email ? [session.email] : [],
			usernames: [session.login],
		});
		return {
			signedIn: true,
			isOwner: owner,
			isPrimaryOwner: owner,
			userId: session.id,
			login: session.login,
			name: session.name || session.login,
			email: session.email,
			imageUrl: session.avatarUrl,
		};
	} catch (error) {
		console.warn(
			"[auth] 读取登录态失败，按未登录处理：",
			error instanceof Error ? error.message : error,
		);
		return ANONYMOUS_VIEWER;
	}
}

export async function getViewer(): Promise<Viewer> {
	try {
		const request = getRequest();
		return getViewerFromCookieHeader(request.headers.get("cookie"));
	} catch (error) {
		console.warn(
			"[auth] 获取登录状态失败，按未登录处理：",
			error instanceof Error ? error.message : error,
		);
		return ANONYMOUS_VIEWER;
	}
}

export class ForbiddenError extends Error {
	constructor(message = "仅站点所有者可执行此操作") {
		super(message);
		this.name = "ForbiddenError";
	}
}

export async function requireOwner(): Promise<Viewer> {
	const viewer = await getViewer();
	if (!viewer.signedIn) {
		throw new ForbiddenError("请先登录");
	}
	if (!viewer.isOwner) {
		throw new ForbiddenError("仅站点所有者可执行此操作");
	}
	return viewer;
}
