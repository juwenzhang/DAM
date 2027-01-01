import { createHash, randomBytes } from "node:crypto";
import type { Actor } from "@dam/contracts/auth/actor";
import {
	type ApiKeyScope,
	type ApiKeyView,
	type CreateApiKeyInput,
	type CreateApiKeyResult,
	normalizeApiKeyScopes,
} from "@dam/contracts/auth/api-key";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { type ApiKey, SiteRole } from "@dam/server-kit/generated/prisma/client";
import { isOwnerIdentity } from "#/modules/auth/application/auth.service.server";

export const API_KEY_PREFIX = "dam_key_";
export const API_KEY_MAX_TTL_DAYS = 366;
export const API_KEY_MAX_PER_USER = 20;

const API_KEY_PATTERN = /^dam_key_[A-Za-z0-9_-]{20,200}$/;

export function hashApiKey(token: string): string {
	return createHash("sha256").update(token).digest("hex");
}

export function isApiKeyTokenFormat(token: string): boolean {
	return API_KEY_PATTERN.test(token);
}

function apiKeyStatus(key: ApiKey): ApiKeyView["status"] {
	if (key.revokedAt) return "revoked";
	if (key.expiresAt && key.expiresAt.getTime() <= Date.now()) return "expired";
	return "active";
}

export function toApiKeyView(key: ApiKey): ApiKeyView {
	return {
		id: key.id,
		name: key.name,
		keyPrefix: key.keyPrefix,
		scopes: normalizeApiKeyScopes(key.scopes),
		expiresAt: key.expiresAt?.toISOString() ?? null,
		lastUsedAt: key.lastUsedAt?.toISOString() ?? null,
		revokedAt: key.revokedAt?.toISOString() ?? null,
		createdAt: key.createdAt.toISOString(),
		status: apiKeyStatus(key),
	};
}

export async function listApiKeysByUser(userId: string): Promise<ApiKeyView[]> {
	const prisma = getPrisma();
	const rows = await prisma.apiKey.findMany({
		where: { userId },
		orderBy: { createdAt: "desc" },
	});
	return rows.map(toApiKeyView);
}

export async function createApiKeyRecord(
	userId: string,
	input: CreateApiKeyInput,
): Promise<CreateApiKeyResult> {
	const prisma = getPrisma();
	const activeCount = await prisma.apiKey.count({
		where: { userId, revokedAt: null },
	});
	if (activeCount >= API_KEY_MAX_PER_USER) {
		throw new Error(`每个账号最多创建 ${API_KEY_MAX_PER_USER} 个 API Key`);
	}

	const token = `${API_KEY_PREFIX}${randomBytes(32).toString("base64url")}`;
	const keyHash = hashApiKey(token);
	const keyPrefix = token.slice(0, 16);
	const expiresAt = new Date(
		Date.now() + input.expiresInDays * 24 * 60 * 60 * 1000,
	);
	const created = await prisma.apiKey.create({
		data: {
			userId,
			name: input.name.trim(),
			keyPrefix,
			keyHash,
			scopes: input.scopes,
			expiresAt,
		},
	});
	return { apiKey: toApiKeyView(created), token };
}

export async function revokeApiKeyRecord(
	userId: string,
	keyId: string,
): Promise<boolean> {
	const prisma = getPrisma();
	const updated = await prisma.apiKey.updateMany({
		where: { id: keyId, userId, revokedAt: null },
		data: { revokedAt: new Date() },
	});
	return updated.count > 0;
}

export type UpdateApiKeyRecordResult =
	| { status: "updated"; apiKey: ApiKeyView }
	| { status: "not_found" }
	| { status: "revoked" }
	| { status: "expired" };

/** 修改当前用户已有 API Key 的名称与 scopes；仅有效（未撤销、未过期）Key 可修改 */
export async function updateApiKeyRecord(
	userId: string,
	keyId: string,
	input: { name?: string; scopes?: ApiKeyScope[] },
): Promise<UpdateApiKeyRecordResult> {
	const prisma = getPrisma();
	const existing = await prisma.apiKey.findFirst({
		where: { id: keyId, userId },
	});
	if (!existing) return { status: "not_found" };
	if (existing.revokedAt) return { status: "revoked" };
	if (existing.expiresAt && existing.expiresAt.getTime() <= Date.now()) {
		return { status: "expired" };
	}
	const updated = await prisma.apiKey.update({
		where: { id: existing.id },
		data: {
			...(input.name !== undefined ? { name: input.name } : {}),
			...(input.scopes !== undefined ? { scopes: input.scopes } : {}),
		},
	});
	return { status: "updated", apiKey: toApiKeyView(updated) };
}

/** 校验 Bearer API Key 并映射为统一 Actor（kind=api-key） */
export async function resolveApiKeyActor(token: string): Promise<Actor | null> {
	if (!isApiKeyTokenFormat(token)) return null;
	const prisma = getPrisma();
	const record = await prisma.apiKey.findUnique({
		where: { keyHash: hashApiKey(token) },
		include: { user: true },
	});
	if (!record || record.revokedAt) return null;
	if (record.expiresAt && record.expiresAt.getTime() <= Date.now()) return null;

	// 记录最近使用时间；失败不影响鉴权
	void prisma.apiKey
		.update({
			where: { id: record.id },
			data: { lastUsedAt: new Date() },
		})
		.catch(() => {});

	const user = record.user;
	const isPrimaryOwner = isOwnerIdentity({
		usernames: [user.githubLogin],
		emails: user.email ? [user.email] : [],
	});
	const isOwner = user.role === SiteRole.OWNER || isPrimaryOwner;
	const permissions: ApiKeyScope[] = normalizeApiKeyScopes(record.scopes);
	return {
		kind: "api-key",
		userId: user.id,
		identityId: user.githubId,
		login: user.githubLogin,
		email: user.email ?? undefined,
		name: user.name,
		isOwner,
		isPrimaryOwner,
		permissions,
		tokenId: record.id,
	};
}
