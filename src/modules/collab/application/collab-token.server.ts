import { createHmac, timingSafeEqual } from "node:crypto";
import {
	COLLAB_TOKEN_TTL_SECONDS,
	type CollabTokenPayload,
} from "#/modules/collab/contracts/collab";

function sign(unsigned: string, secret: string): string {
	return createHmac("sha256", secret).update(unsigned).digest("base64url");
}

export function getCollabTokenSecret(): string | null {
	const secret = process.env.COLLAB_TOKEN_SECRET?.trim();
	return secret ? secret : null;
}

export function getCollabWsUrl(): string | null {
	const url = process.env.COLLAB_WS_URL?.trim();
	return url ? url.replace(/\/+$/, "") : null;
}

export function signCollabToken(
	input: Omit<CollabTokenPayload, "exp">,
	options: { secret?: string; ttlSeconds?: number; now?: number } = {},
): string {
	const secret = options.secret ?? getCollabTokenSecret();
	if (!secret) throw new Error("COLLAB_TOKEN_SECRET 未配置");
	const payload: CollabTokenPayload = {
		...input,
		exp:
			Math.floor((options.now ?? Date.now()) / 1000) +
			(options.ttlSeconds ?? COLLAB_TOKEN_TTL_SECONDS),
	};
	const encoded = Buffer.from(JSON.stringify(payload)).toString("base64url");
	return `${encoded}.${sign(encoded, secret)}`;
}

export function verifyCollabToken(
	token: string,
	options: { secret?: string; now?: number } = {},
): CollabTokenPayload | null {
	const secret = options.secret ?? getCollabTokenSecret();
	if (!secret || !token) return null;
	const [encoded, signature] = token.split(".");
	if (!encoded || !signature) return null;
	const expected = sign(encoded, secret);
	const expectedBuffer = Buffer.from(expected);
	const actualBuffer = Buffer.from(signature);
	if (
		expectedBuffer.length !== actualBuffer.length ||
		!timingSafeEqual(expectedBuffer, actualBuffer)
	) {
		return null;
	}
	try {
		const payload = JSON.parse(
			Buffer.from(encoded, "base64url").toString("utf8"),
		) as Partial<CollabTokenPayload>;
		if (
			typeof payload.slug !== "string" ||
			typeof payload.userId !== "string" ||
			typeof payload.login !== "string" ||
			typeof payload.isOwner !== "boolean" ||
			typeof payload.exp !== "number"
		) {
			return null;
		}
		const nowSeconds = Math.floor((options.now ?? Date.now()) / 1000);
		if (payload.exp <= nowSeconds) return null;
		return payload as CollabTokenPayload;
	} catch {
		return null;
	}
}
