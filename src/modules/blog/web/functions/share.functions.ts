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
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		const { createPostShareLink } = await import(
			"#/modules/blog/application/share.service.server"
		);
		return createPostShareLink(ctx.data, actor);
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
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { isSignedInActor } = await import("#/modules/auth/contracts/actor");
		const actor = await getRequestActor();
		const signedIn = isSignedInActor(actor);
		const { resolveSharedPost, shareSeenCookieName } = await import(
			"#/modules/blog/application/share.service.server"
		);
		const token = ctx.data;
		if (!token) {
			return resolveSharedPost(token, actor, { consume: false });
		}

		const { getCookie, getRequest, setCookie } = await import(
			"@tanstack/react-start/server"
		);
		const { isSecureRequest } = await import(
			"#/modules/auth/infrastructure/session.server"
		);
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
		const shouldConsume = !signedIn && !seenCookie && !isBot && !isPrefetch;

		const result = await resolveSharedPost(token, actor, {
			consume: shouldConsume,
			bypassLimit: !signedIn && seenCookie,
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

const shareTokenIdSchema = (data: unknown): string | null => {
	const id =
		typeof data === "object" && data !== null && "id" in data
			? (data as { id?: unknown }).id
			: data;
	if (typeof id !== "string") return null;
	const trimmed = id.trim();
	return trimmed.length > 0 && trimmed.length <= 64 ? trimmed : null;
};

export const listShareTokensFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		if (!actor.isOwner) {
			return { allowed: false as const, tokens: [] };
		}
		const { listShareTokensForAdmin } = await import(
			"#/modules/blog/application/share.service.server"
		);
		return {
			allowed: true as const,
			tokens: await listShareTokensForAdmin(actor),
		};
	},
);

export const revokeShareTokenFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const id = shareTokenIdSchema(data);
		if (!id) throw new Error("无效的分享令牌 ID");
		return id;
	})
	.handler(async (ctx) => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requireOwnerActor();
		const { revokeShareTokenById } = await import(
			"#/modules/blog/application/share.service.server"
		);
		return { revoked: await revokeShareTokenById(ctx.data, actor) };
	});

export const deleteShareTokenFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const id = shareTokenIdSchema(data);
		if (!id) throw new Error("无效的分享令牌 ID");
		return id;
	})
	.handler(async (ctx) => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requireOwnerActor();
		const { deleteShareTokenById } = await import(
			"#/modules/blog/application/share.service.server"
		);
		return { deleted: await deleteShareTokenById(ctx.data, actor) };
	});

const renewShareTokenSchema = (
	data: unknown,
): {
	id: string;
	expiresInDays: number;
	resetUsedCount: boolean;
} | null => {
	if (typeof data !== "object" || data === null) return null;
	const payload = data as {
		id?: unknown;
		expiresInDays?: unknown;
		resetUsedCount?: unknown;
	};
	if (typeof payload.id !== "string" || !payload.id.trim()) return null;
	const id = payload.id.trim();
	if (id.length > 64) return null;
	const daysRaw = payload.expiresInDays ?? 7;
	if (
		typeof daysRaw !== "number" ||
		!Number.isInteger(daysRaw) ||
		daysRaw < 1 ||
		daysRaw > 365
	) {
		return null;
	}
	return {
		id,
		expiresInDays: daysRaw,
		resetUsedCount: Boolean(payload.resetUsedCount),
	};
};

export const renewShareTokenFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = renewShareTokenSchema(data);
		if (!parsed) throw new Error("无效的续期参数");
		return parsed;
	})
	.handler(async (ctx) => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await requireOwnerActor();
		const { renewShareTokenById } = await import(
			"#/modules/blog/application/share.service.server"
		);
		const token = await renewShareTokenById(ctx.data.id, actor, {
			expiresInDays: ctx.data.expiresInDays,
			resetUsedCount: ctx.data.resetUsedCount,
		});
		if (!token) throw new Error("分享令牌不存在");
		return { token };
	});
