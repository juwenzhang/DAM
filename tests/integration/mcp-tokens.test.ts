import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("#/modules/auth/application/auth.service.server", () => ({
	isOwnerIdentity: rstest.fn(),
}));

rstest.mock(
	"#/modules/notifications/application/notification.service.server",
	() => ({
		createNotification: rstest.fn(),
	}),
);

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	McpRole,
	NotificationType,
} from "@dam/server-kit/generated/prisma/client";
import { isOwnerIdentity } from "#/modules/auth/application/auth.service.server";
import {
	createMcpTokenForActor,
	getMcpAccessOverviewForActor,
	listMcpUsersForActor,
	revokeMcpTokenForActor,
	updateMcpUserForActor,
} from "#/modules/mcp/application/access.service.server";
import {
	createMcpToken,
	ensureMcpUser,
	hashMcpToken,
	listMcpTokens,
	listMcpUsers,
	MCP_TOKEN_MAX_PER_USER,
	resolveMcpToken,
	revokeMcpToken,
	updateMcpUser,
} from "#/modules/mcp/infrastructure/tokens.server";
import { createNotification } from "#/modules/notifications/application/notification.service.server";
import {
	emptyActor,
	ownerActor,
	standardViewer,
} from "../helpers/api-v1-route";

const isOwnerIdentityMock = rstest.mocked(isOwnerIdentity);
const createNotificationMock = rstest.mocked(createNotification);
const getPrismaMock = rstest.mocked(getPrisma);

interface PrismaMock {
	mcpUser: {
		upsert: ReturnType<typeof rstest.fn>;
		findUnique: ReturnType<typeof rstest.fn>;
		findMany: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
	};
	mcpAccessToken: {
		findMany: ReturnType<typeof rstest.fn>;
		findUnique: ReturnType<typeof rstest.fn>;
		count: ReturnType<typeof rstest.fn>;
		create: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
		updateMany: ReturnType<typeof rstest.fn>;
	};
	user: { findUnique: ReturnType<typeof rstest.fn> };
}

function createPrismaMock(): PrismaMock {
	const prisma: PrismaMock = {
		mcpUser: {
			upsert: rstest.fn(),
			findUnique: rstest.fn(),
			findMany: rstest.fn(),
			update: rstest.fn(),
		},
		mcpAccessToken: {
			findMany: rstest.fn(),
			findUnique: rstest.fn(),
			count: rstest.fn(),
			create: rstest.fn(),
			update: rstest.fn(),
			updateMany: rstest.fn(),
		},
		user: { findUnique: rstest.fn() },
	};
	prisma.mcpAccessToken.update.mockResolvedValue({});
	return prisma;
}

function mcpUserRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "mcp-1",
		githubId: "gh-1",
		githubLogin: "alice",
		name: "Alice",
		email: "alice@example.com",
		userId: "user-1",
		role: McpRole.STANDARD,
		permissions: ["posts:read", "posts:write"],
		active: true,
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		updatedAt: new Date("2026-01-02T00:00:00.000Z"),
		...overrides,
	};
}

function mcpTokenRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "token-1",
		userId: "mcp-1",
		name: "CLI",
		tokenPrefix: "dam_mcp_abcd1234…",
		tokenHash: hashMcpToken("dam_mcp_test"),
		scopes: ["posts:read"],
		expiresAt: new Date(Date.now() + 86_400_000),
		revokedAt: null as Date | null,
		lastUsedAt: null as Date | null,
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		...overrides,
	};
}

const signedActor = {
	...standardViewer,
	identityId: "gh-1",
	email: "alice@example.com",
};

describe("MCP token management", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		isOwnerIdentityMock.mockReturnValue(false);
		createNotificationMock.mockResolvedValue({ id: "notification-1" } as never);
		prisma.mcpUser.upsert.mockResolvedValue(mcpUserRow());
		prisma.mcpUser.findMany.mockResolvedValue([]);
		prisma.mcpUser.findUnique.mockResolvedValue(mcpUserRow());
		prisma.mcpUser.update.mockResolvedValue(
			mcpUserRow({ permissions: ["posts:read", "posts:write"], active: true }),
		);
		prisma.mcpAccessToken.findMany.mockResolvedValue([]);
		prisma.mcpAccessToken.count.mockResolvedValue(0);
		prisma.mcpAccessToken.findUnique.mockResolvedValue(null);
		prisma.mcpAccessToken.updateMany.mockResolvedValue({ count: 0 });
		prisma.user.findUnique.mockResolvedValue({ id: "user-1" });
	});

	test("ensureMcpUser validates actor and creates owner/standard role", async () => {
		await expect(ensureMcpUser(emptyActor())).rejects.toBeInstanceOf(
			ActorForbiddenError,
		);
		await expect(
			ensureMcpUser({ ...standardViewer, identityId: undefined }),
		).rejects.toThrow("无法读取当前用户的 GitHub 身份");

		await ensureMcpUser(signedActor);
		expect(prisma.mcpUser.upsert).toHaveBeenCalledWith({
			where: { githubId: "gh-1" },
			create: expect.objectContaining({
				userId: "user-1",
				githubLogin: "alice",
				role: McpRole.STANDARD,
			}),
			update: expect.objectContaining({
				userId: "user-1",
				role: McpRole.STANDARD,
			}),
		});

		await ensureMcpUser({ ...ownerActor, identityId: "gh-owner" });
		expect(prisma.mcpUser.upsert).toHaveBeenLastCalledWith(
			expect.objectContaining({
				create: expect.objectContaining({ role: McpRole.OWNER }),
			}),
		);
	});

	test("createMcpToken validates name, expiry, scopes, active state and limit", async () => {
		for (const input of [
			{ name: "  ", expiresInDays: 30 },
			{ name: "CLI", expiresInDays: 0 },
			{ name: "CLI", expiresInDays: 367 },
			{ name: "CLI", expiresInDays: 30, scopes: ["bogus"] },
		]) {
			await expect(createMcpToken(signedActor, input)).rejects.toThrow();
		}
		await expect(
			createMcpToken(signedActor, {
				name: "CLI",
				expiresInDays: 30,
				scopes: ["posts:delete"],
			}),
		).rejects.toThrow("当前账号没有权限 posts:delete");

		prisma.mcpUser.upsert.mockResolvedValueOnce(mcpUserRow({ active: false }));
		await expect(
			createMcpToken(signedActor, { name: "CLI", expiresInDays: 30 }),
		).rejects.toThrow("账号已被停用");

		prisma.mcpAccessToken.count.mockResolvedValueOnce(MCP_TOKEN_MAX_PER_USER);
		await expect(
			createMcpToken(signedActor, { name: "CLI", expiresInDays: 30 }),
		).rejects.toThrow("有效令牌数量已达上限");
		expect(prisma.mcpAccessToken.create).not.toHaveBeenCalled();
	});

	test("createMcpToken stores hashed token and returns plaintext once", async () => {
		prisma.mcpAccessToken.create.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) => ({
				...mcpTokenRow(),
				...data,
				revokedAt: null,
				lastUsedAt: null,
				createdAt: new Date("2026-01-01T00:00:00.000Z"),
			}),
		);

		const result = await createMcpToken(signedActor, {
			name: " CLI ",
			expiresInDays: 30,
			scopes: ["posts:read", "posts:read"],
		});
		expect(result.token).toMatch(/^dam_mcp_[A-Za-z0-9_-]{20,200}$/);
		expect(result.record).toMatchObject({
			name: "CLI",
			scopes: ["posts:read"],
			effectivePermissions: ["posts:read"],
			status: "active",
		});
		expect(prisma.mcpAccessToken.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				userId: "mcp-1",
				name: "CLI",
				tokenHash: hashMcpToken(result.token),
				scopes: ["posts:read"],
			}),
		});
		const data = prisma.mcpAccessToken.create.mock.calls[0][0].data as {
			expiresAt: Date;
		};
		expect(data.expiresAt.getTime()).toBeGreaterThan(
			Date.now() + 29 * 86_400_000,
		);
	});

	test("revokeMcpToken scopes update to user's active tokens", async () => {
		prisma.mcpAccessToken.updateMany
			.mockResolvedValueOnce({ count: 0 })
			.mockResolvedValueOnce({ count: 1 });
		await expect(revokeMcpToken(signedActor, "token-1")).resolves.toBe(false);
		await expect(revokeMcpToken(signedActor, "token-1")).resolves.toBe(true);
		expect(prisma.mcpAccessToken.updateMany).toHaveBeenLastCalledWith({
			where: { id: "token-1", userId: "mcp-1", revokedAt: null },
			data: { revokedAt: expect.any(Date) },
		});
	});

	test("listMcpTokens maps statuses and effective permissions", async () => {
		prisma.mcpAccessToken.findMany.mockResolvedValue([
			mcpTokenRow(),
			mcpTokenRow({
				id: "expired",
				expiresAt: new Date(Date.now() - 1000),
				scopes: ["posts:write"],
			}),
			mcpTokenRow({ id: "revoked", revokedAt: new Date() }),
		]);
		const tokens = await listMcpTokens({
			...mcpUserRow(),
			permissions: ["posts:write"],
		});
		expect(tokens.map((item) => item.status)).toEqual([
			"active",
			"expired",
			"revoked",
		]);
		expect(tokens[1]).toMatchObject({
			effectivePermissions: ["posts:write"],
		});
	});

	test("resolveMcpToken handles invalid/revoked/expired/disabled tokens", async () => {
		await expect(resolveMcpToken("bad")).resolves.toEqual({
			ok: false,
			code: "invalid",
			message: "无效的 MCP 访问令牌",
		});
		const token = `dam_mcp_${"a".repeat(32)}`;
		prisma.mcpAccessToken.findUnique.mockResolvedValueOnce(null);
		await expect(resolveMcpToken(token)).resolves.toMatchObject({
			ok: false,
			code: "invalid",
		});
		prisma.mcpAccessToken.findUnique.mockResolvedValueOnce({
			...mcpTokenRow(),
			revokedAt: new Date(),
			user: mcpUserRow(),
		});
		await expect(resolveMcpToken(token)).resolves.toMatchObject({
			ok: false,
			code: "revoked",
		});
		prisma.mcpAccessToken.findUnique.mockResolvedValueOnce({
			...mcpTokenRow({ expiresAt: new Date(Date.now() - 1000) }),
			user: mcpUserRow(),
		});
		await expect(resolveMcpToken(token)).resolves.toMatchObject({
			ok: false,
			code: "expired",
		});
		prisma.mcpAccessToken.findUnique.mockResolvedValueOnce({
			...mcpTokenRow(),
			user: mcpUserRow({ active: false }),
		});
		await expect(resolveMcpToken(token)).resolves.toMatchObject({
			ok: false,
			code: "disabled",
		});
	});

	test("resolveMcpToken returns auth context, resolves site user and updates lastUsedAt", async () => {
		const token = `dam_mcp_${"b".repeat(32)}`;
		prisma.mcpAccessToken.findUnique.mockResolvedValue({
			...mcpTokenRow({ userId: "mcp-1", lastUsedAt: null }),
			user: mcpUserRow({ userId: null, role: McpRole.STANDARD }),
		});
		isOwnerIdentityMock.mockReturnValue(true);

		const result = await resolveMcpToken(token);
		expect(result.ok).toBe(true);
		if (result.ok) {
			expect(result.auth).toMatchObject({
				tokenId: "token-1",
				tokenName: "CLI",
				user: {
					id: "mcp-1",
					siteUserId: "user-1",
					role: "owner",
				},
				permissions: ["posts:read"],
			});
		}
		expect(prisma.mcpAccessToken.findUnique).toHaveBeenCalledWith({
			where: { tokenHash: hashMcpToken(token) },
			include: { user: true },
		});
		expect(prisma.mcpUser.update).toHaveBeenCalledWith({
			where: { id: "mcp-1" },
			data: { role: McpRole.OWNER },
		});
		expect(prisma.mcpAccessToken.update).toHaveBeenCalledWith({
			where: { id: "token-1" },
			data: { lastUsedAt: expect.any(Date) },
		});
		expect(prisma.user.findUnique).toHaveBeenCalledWith({
			where: { githubId: "gh-1" },
			select: { id: true },
		});
	});

	test("resolveMcpToken skips lastUsedAt update within 60s", async () => {
		const token = `dam_mcp_${"c".repeat(32)}`;
		prisma.mcpAccessToken.findUnique.mockResolvedValue({
			...mcpTokenRow({ lastUsedAt: new Date() }),
			user: mcpUserRow(),
		});
		const result = await resolveMcpToken(token);
		expect(result.ok).toBe(true);
		expect(prisma.mcpAccessToken.update).not.toHaveBeenCalled();
	});

	test("listMcpUsers and updateMcpUser validate owner targets and notify changes", async () => {
		prisma.mcpUser.findMany.mockResolvedValue([
			{
				...mcpUserRow(),
				tokens: [
					{ revokedAt: null, expiresAt: new Date(Date.now() + 1000) },
					{ revokedAt: new Date(), expiresAt: new Date(Date.now() + 1000) },
					{ revokedAt: null, expiresAt: new Date(Date.now() - 1000) },
				],
			},
		]);
		const users = await listMcpUsers();
		expect(users[0]).toMatchObject({
			id: "mcp-1",
			tokenCount: 3,
			activeTokenCount: 1,
			role: "standard",
		});

		prisma.mcpUser.findUnique.mockResolvedValueOnce(null);
		await expect(updateMcpUser({ id: "missing" })).rejects.toThrow(
			"MCP 用户不存在",
		);

		prisma.mcpUser.findUnique.mockResolvedValueOnce(
			mcpUserRow({ role: McpRole.OWNER }),
		);
		await expect(updateMcpUser({ id: "mcp-1" })).rejects.toThrow(
			"站长账号始终拥有全部权限",
		);

		prisma.mcpUser.findUnique.mockResolvedValue(mcpUserRow());
		await expect(
			updateMcpUser({ id: "mcp-1", permissions: ["bogus"] }),
		).rejects.toThrow("未知权限：bogus");

		prisma.mcpUser.update.mockResolvedValueOnce(
			mcpUserRow({ permissions: ["posts:write"], active: false }),
		);
		const updated = await updateMcpUser(
			{ id: "mcp-1", permissions: ["posts:write"], active: false },
			{ actorUserId: "owner-1" },
		);
		expect(updated).toMatchObject({
			id: "mcp-1",
			role: "standard",
			active: false,
		});
		expect(createNotificationMock).toHaveBeenCalledWith(
			expect.objectContaining({
				recipientUserId: "user-1",
				type: NotificationType.PERMISSION_UPDATED,
				actorUserId: "owner-1",
			}),
		);

		createNotificationMock.mockClear();
		prisma.mcpUser.update.mockResolvedValueOnce(
			mcpUserRow({ permissions: ["posts:read", "posts:write"], active: true }),
		);
		await updateMcpUser({ id: "mcp-1" });
		expect(createNotificationMock).not.toHaveBeenCalled();
	});

	test("access service wrappers enforce owner-only admin operations", async () => {
		await expect(getMcpAccessOverviewForActor(emptyActor())).resolves.toEqual({
			signedIn: false,
		});
		await expect(
			getMcpAccessOverviewForActor(signedActor),
		).resolves.toMatchObject({
			signedIn: true,
			canManageUsers: false,
			user: { githubLogin: "alice", role: "standard" },
		});

		prisma.mcpAccessToken.create.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) => ({
				...mcpTokenRow(),
				...data,
				revokedAt: null,
				lastUsedAt: null,
				createdAt: new Date("2026-01-01T00:00:00.000Z"),
			}),
		);
		await expect(
			createMcpTokenForActor(signedActor, { name: "CLI", expiresInDays: 30 }),
		).resolves.toMatchObject({ record: { status: "active" } });

		prisma.mcpAccessToken.updateMany.mockResolvedValueOnce({ count: 1 });
		await expect(revokeMcpTokenForActor(signedActor, "token-1")).resolves.toBe(
			true,
		);

		await expect(listMcpUsersForActor(signedActor)).rejects.toBeInstanceOf(
			ActorForbiddenError,
		);
		await expect(
			updateMcpUserForActor(signedActor, { id: "mcp-1", active: false }),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(listMcpUsersForActor(ownerActor)).resolves.toEqual([]);
	});
});
