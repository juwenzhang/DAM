import { createServerFn } from "@tanstack/react-start";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const createShareLinkFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const slug =
			typeof data === "object" && data !== null && "slug" in data
				? (data as { slug?: unknown }).slug
				: data;
		if (typeof slug !== "string") throw new Error("无效的文章 slug");
		const normalized = slug.trim().toLowerCase();
		if (!SLUG_PATTERN.test(normalized)) throw new Error("无效的文章 slug");
		return normalized;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		if (!viewer.signedIn) {
			throw new Error("请先登录后再分享文章");
		}
		const { createPostShareLink } = await import("./share.server");
		return createPostShareLink(ctx.data, viewer);
	});

export const getSharedPostFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const token =
			typeof data === "object" && data !== null && "token" in data
				? (data as { token?: unknown }).token
				: data;
		if (typeof token !== "string") return "";
		const normalized = token.trim();
		return normalized.length > 200 ? "" : normalized;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import("#/features/auth/auth.server");
		const viewer = await getViewer();
		const { resolveSharedPost, shareSeenCookieName } = await import(
			"./share.server"
		);
		const token = ctx.data;
		if (!token) {
			return resolveSharedPost(token, viewer, { consume: false });
		}

		const { getCookie, getRequest, setCookie } = await import(
			"@tanstack/react-start/server"
		);
		const { isSecureRequest } = await import("#/features/auth/session.server");
		const request = getRequest();
		const userAgent = request.headers.get("user-agent") ?? "";
		const purpose = [
			request.headers.get("purpose"),
			request.headers.get("sec-purpose"),
			request.headers.get("x-purpose"),
			request.headers.get("x-moz"),
		]
			.filter(Boolean)
			.join(" ")
			.toLowerCase();
		const isPrefetch = /prefetch|prerender|preview/.test(purpose);
		const isBot =
			/bot|crawler|spider|crawling|facebookexternalhit|twitterbot|telegrambot|slackbot|discordbot|whatsapp|linkedinbot|embedly|pinterest|skypeuripreview|headlesschrome|phantomjs|curl\/|wget\/|python-requests|go-http-client|okhttp|googlebot|bingbot|yandexbot|baiduspider|sogou|bytespider|applebot/i.test(
				userAgent,
			);
		const cookieName = shareSeenCookieName(token);
		const seenCookie = Boolean(getCookie(cookieName));
		const shouldConsume =
			!viewer.signedIn && !seenCookie && !isBot && !isPrefetch;

		const result = await resolveSharedPost(token, viewer, {
			consume: shouldConsume,
			bypassLimit: !viewer.signedIn && seenCookie,
		});

		if (result.status === "ok" && shouldConsume) {
			const expiresAt = new Date(result.share.expiresAt).getTime();
			const maxAge = Math.max(60, Math.floor((expiresAt - Date.now()) / 1000));
			setCookie(cookieName, "1", {
				httpOnly: true,
				sameSite: "lax",
				path: "/",
				maxAge,
				secure: isSecureRequest(request),
			});
		}
		return result;
	});
