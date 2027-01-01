import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

rstest.mock("#/modules/auth/application/auth.service.server", () => ({
	isOwnerIdentity: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { API_KEY_SCOPES } from "@dam/contracts/auth/api-key";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	createApiKeyForActor,
	getAllowedApiKeyScopes,
	getApiKeyOverviewForActor,
	revokeApiKeyForActor,
	updateApiKeyForActor,
} from "#/modules/auth/application/api-key.service.server";
import { isOwnerIdentity } from "#/modules/auth/application/auth.service.server";
import {
	emptyActor,
	makeApiKeyActor,
	ownerActor,
	standardViewer,
} from "../helpers/api-v1-route";

const getPrismaMock = rstest.mocked(getPrisma);
const isOwnerIdentityMock = rstest.mocked(isOwnerIdentity);

interface ApiKeyRow {
	id: string;
	userId: string;
	name: string;
	keyPrefix: string;
	keyHash: string;
	scopes: string[];
	expiresAt: Date | null;
	lastUsedAt: Date | null;
	revokedAt: Date | null;
	createdAt: Date;
}

const baseRow: ApiKeyRow = {
	id: "key-1",
	userId: "user-1",
	name: "CLI",
	keyPrefix: "dam_key_abcd1234",
	keyHash: "hash",
	scopes: ["posts:read"],
	expiresAt: new Date("2099-01-01T00:00:00.000Z"),
	lastUsedAt: null,
	revokedAt: null,
	createdAt: new Date("2026-01-01T00:00:00.000Z"),
};

function createPrismaMock() {
	return {
		apiKey: {
			findMany: rstest.fn(),
			count: rstest.fn(),
			create: rstest.fn(),
			updateMany: rstest.fn(),
			findFirst: rstest.fn(),
			update: rstest.fn(),
			findUnique: rstest.fn(),
		},
	};
}

let prisma: ReturnType<typeof createPrismaMock>;

beforeEach(() => {
	rstest.clearAllMocks();
	isOwnerIdentityMock.mockReturnValue(false);
	prisma = createPrismaMock();
	getPrismaMock.mockReturnValue(prisma as never);
	prisma.apiKey.findMany.mockResolvedValue([baseRow]);
	prisma.apiKey.count.mockResolvedValue(0);
	prisma.apiKey.create.mockImplementation(
		({ data }: { data: Partial<ApiKeyRow> }) =>
			Promise.resolve({ ...baseRow, ...data }),
	);
	prisma.apiKey.findFirst.mockResolvedValue(baseRow);
	prisma.apiKey.update.mockImplementation(
		({ data }: { data: Partial<ApiKeyRow> }) =>
			Promise.resolve({ ...baseRow, ...data }),
	);
	prisma.apiKey.updateMany.mockResolvedValue({ count: 1 });
});

describe("getAllowedApiKeyScopes", () => {
	test("owner can grant every scope", () => {
		expect(getAllowedApiKeyScopes(ownerActor)).toEqual([...API_KEY_SCOPES]);
	});

	test("standard viewer gets defaults plus own permissions", () => {
		const allowed = getAllowedApiKeyScopes(standardViewer);
		expect(allowed).toContain("posts:read");
		expect(allowed).toContain("api-keys:read");
		expect(allowed).toContain("api-keys:write");
		expect(allowed).toContain("notifications:write");
		expect(allowed).toContain("share:write");
		expect(allowed).toContain("posts:write");
		expect(allowed).not.toContain("projects:write");
		expect(allowed).not.toContain("users:write");
		expect(allowed).not.toContain("announcements:send");
	});

	test("api key actor only gets its own permissions", () => {
		expect(
			getAllowedApiKeyScopes(makeApiKeyActor(["posts:read", "site:write"])),
		).toEqual(["posts:read", "site:write"]);
		expect(getAllowedApiKeyScopes(makeApiKeyActor(["unknown"]))).toEqual([]);
	});
});

describe("getApiKeyOverviewForActor", () => {
	test("anonymous gets empty overview", async () => {
		const overview = await getApiKeyOverviewForActor(emptyActor());
		expect(overview).toEqual({ signedIn: false, keys: [], allowedScopes: [] });
		expect(prisma.apiKey.findMany).not.toHaveBeenCalled();
	});

	test("signed-in actor gets keys and allowed scopes", async () => {
		const overview = await getApiKeyOverviewForActor(standardViewer);
		expect(overview.signedIn).toBe(true);
		expect(overview.keys).toHaveLength(1);
		expect(overview.keys[0]).toMatchObject({
			id: "key-1",
			status: "active",
			scopes: ["posts:read"],
		});
		expect(prisma.apiKey.findMany).toHaveBeenCalledWith({
			where: { userId: "user-1" },
			orderBy: { createdAt: "desc" },
		});
	});

	test("api key actor sees limited allowed scopes", async () => {
		const actor = makeApiKeyActor([
			"api-keys:write",
			"posts:read",
			"api-keys:read",
		]);
		const overview = await getApiKeyOverviewForActor(actor);
		expect(overview.allowedScopes).toEqual([
			"posts:read",
			"api-keys:read",
			"api-keys:write",
		]);
	});
});

describe("createApiKeyForActor", () => {
	test("requires sign-in", async () => {
		await expect(
			createApiKeyForActor(emptyActor(), {
				name: "CLI",
				scopes: ["posts:read"],
				expiresInDays: 30,
			}),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(prisma.apiKey.create).not.toHaveBeenCalled();
	});

	test("validates name, ttl and scopes", async () => {
		await expect(
			createApiKeyForActor(standardViewer, {
				name: "  ",
				scopes: ["posts:read"],
				expiresInDays: 30,
			}),
		).rejects.toThrow("请填写 API Key 名称");
		await expect(
			createApiKeyForActor(standardViewer, {
				name: "x".repeat(65),
				scopes: ["posts:read"],
				expiresInDays: 30,
			}),
		).rejects.toThrow("API Key 名称最长 64 个字符");
		await expect(
			createApiKeyForActor(standardViewer, {
				name: "CLI",
				scopes: ["posts:read"],
				expiresInDays: 0,
			}),
		).rejects.toThrow("有效期必须在 1 到 366 天之间");
		await expect(
			createApiKeyForActor(standardViewer, {
				name: "CLI",
				scopes: ["nope"],
				expiresInDays: 30,
			}),
		).rejects.toThrow("未知权限：nope");
		await expect(
			createApiKeyForActor(standardViewer, {
				name: "CLI",
				scopes: [],
				expiresInDays: 30,
			}),
		).rejects.toThrow("请至少选择一项权限");
		await expect(
			createApiKeyForActor(standardViewer, {
				name: "CLI",
				scopes: ["users:write"],
				expiresInDays: 30,
			}),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(prisma.apiKey.create).not.toHaveBeenCalled();
	});

	test("creates key with trimmed name and deduped scopes", async () => {
		const result = await createApiKeyForActor(ownerActor, {
			name: "  CI  ",
			scopes: ["posts:read", "posts:read", "site:read"],
			expiresInDays: 30,
		});
		expect(result.token.startsWith("dam_key_")).toBe(true);
		expect(prisma.apiKey.create).toHaveBeenCalledWith({
			data: expect.objectContaining({
				userId: "owner-1",
				name: "CI",
				scopes: ["posts:read", "site:read"],
			}),
		});
		expect(result.apiKey.name).toBe("CI");
	});

	test("api key actor cannot create without api-keys:write", async () => {
		await expect(
			createApiKeyForActor(makeApiKeyActor(["api-keys:read", "posts:read"]), {
				name: "CLI",
				scopes: ["posts:read"],
				expiresInDays: 30,
			}),
		).rejects.toThrow("缺少权限：api-keys:write");
		expect(prisma.apiKey.create).not.toHaveBeenCalled();
	});

	test("api key actor cannot grant scopes beyond itself", async () => {
		const actor = makeApiKeyActor(["api-keys:write", "posts:read"]);
		await expect(
			createApiKeyForActor(actor, {
				name: "CLI",
				scopes: ["posts:write"],
				expiresInDays: 30,
			}),
		).rejects.toThrow("当前账号无权授予：posts:write");
		expect(prisma.apiKey.create).not.toHaveBeenCalled();

		await createApiKeyForActor(actor, {
			name: "CLI",
			scopes: ["posts:read"],
			expiresInDays: 30,
		});
		expect(prisma.apiKey.create).toHaveBeenCalledTimes(1);
	});

	test("enforces max active keys per user", async () => {
		prisma.apiKey.count.mockResolvedValue(20);
		await expect(
			createApiKeyForActor(standardViewer, {
				name: "CLI",
				scopes: ["posts:read"],
				expiresInDays: 30,
			}),
		).rejects.toThrow("每个账号最多创建 20 个 API Key");
		expect(prisma.apiKey.create).not.toHaveBeenCalled();
	});
});

describe("updateApiKeyForActor", () => {
	test("requires sign-in and api-keys:write for api key actors", async () => {
		await expect(
			updateApiKeyForActor(emptyActor(), "key-1", { name: "New" }),
		).rejects.toThrow("请先登录");
		await expect(
			updateApiKeyForActor(makeApiKeyActor(["api-keys:read"]), "key-1", {
				name: "New",
			}),
		).rejects.toThrow("缺少权限：api-keys:write");
		expect(prisma.apiKey.findFirst).not.toHaveBeenCalled();
		expect(prisma.apiKey.update).not.toHaveBeenCalled();
	});

	test("validates input before touching the database", async () => {
		await expect(
			updateApiKeyForActor(ownerActor, "  ", { name: "New" }),
		).rejects.toThrow("无效的 API Key ID");
		await expect(updateApiKeyForActor(ownerActor, "key-1", {})).rejects.toThrow(
			"请至少提供名称或权限中的一项",
		);
		await expect(
			updateApiKeyForActor(ownerActor, "key-1", { name: " " }),
		).rejects.toThrow("请填写 API Key 名称");
		await expect(
			updateApiKeyForActor(ownerActor, "key-1", { name: "x".repeat(65) }),
		).rejects.toThrow("API Key 名称最长 64 个字符");
		await expect(
			updateApiKeyForActor(ownerActor, "key-1", { scopes: [] }),
		).rejects.toThrow("请至少选择一项权限");
		await expect(
			updateApiKeyForActor(ownerActor, "key-1", { scopes: ["posts:archive"] }),
		).rejects.toThrow("未知权限：posts:archive");
		expect(prisma.apiKey.findFirst).not.toHaveBeenCalled();
		expect(prisma.apiKey.update).not.toHaveBeenCalled();
	});

	test("updates name and scopes for the signed-in user", async () => {
		const updated = await updateApiKeyForActor(standardViewer, " key-1 ", {
			name: "  Renamed  ",
			scopes: ["posts:read", "posts:write", "posts:read"],
		});
		expect(updated).toMatchObject({
			id: "key-1",
			name: "Renamed",
			scopes: ["posts:read", "posts:write"],
			status: "active",
		});
		expect(prisma.apiKey.findFirst).toHaveBeenCalledWith({
			where: { id: "key-1", userId: "user-1" },
		});
		expect(prisma.apiKey.update).toHaveBeenCalledWith({
			where: { id: "key-1" },
			data: { name: "Renamed", scopes: ["posts:read", "posts:write"] },
		});
	});

	test("allows partial updates without overwriting the other field", async () => {
		await updateApiKeyForActor(ownerActor, "key-1", { name: "Only name" });
		expect(prisma.apiKey.update).toHaveBeenCalledWith({
			where: { id: "key-1" },
			data: { name: "Only name" },
		});
		prisma.apiKey.update.mockClear();
		await updateApiKeyForActor(ownerActor, "key-1", { scopes: ["site:read"] });
		expect(prisma.apiKey.update).toHaveBeenCalledWith({
			where: { id: "key-1" },
			data: { scopes: ["site:read"] },
		});
	});

	test("returns null when the key does not belong to the actor", async () => {
		prisma.apiKey.findFirst.mockResolvedValue(null);
		const result = await updateApiKeyForActor(standardViewer, "missing", {
			name: "New",
		});
		expect(result).toBeNull();
		expect(prisma.apiKey.update).not.toHaveBeenCalled();
	});

	test("rejects revoked and expired keys", async () => {
		prisma.apiKey.findFirst.mockResolvedValueOnce({
			...baseRow,
			revokedAt: new Date("2026-02-01T00:00:00.000Z"),
		});
		await expect(
			updateApiKeyForActor(ownerActor, "key-1", { name: "New" }),
		).rejects.toThrow("已撤销的 API Key 不可修改");

		prisma.apiKey.findFirst.mockResolvedValueOnce({
			...baseRow,
			expiresAt: new Date("2000-01-01T00:00:00.000Z"),
		});
		await expect(
			updateApiKeyForActor(ownerActor, "key-1", { name: "New" }),
		).rejects.toThrow("已过期的 API Key 不可修改");
		expect(prisma.apiKey.update).not.toHaveBeenCalled();
	});

	test("api key actor can update its own key within its scopes", async () => {
		const actor = makeApiKeyActor([
			"api-keys:read",
			"api-keys:write",
			"posts:read",
		]);
		const result = await updateApiKeyForActor(actor, "key-1", {
			name: "Rotated",
			scopes: ["posts:read"],
		});
		expect(result?.name).toBe("Rotated");
		expect(prisma.apiKey.findFirst).toHaveBeenCalledWith({
			where: { id: "key-1", userId: "user-2" },
		});
	});

	test("api key actor cannot escalate scopes beyond its own permissions", async () => {
		const actor = makeApiKeyActor(["api-keys:write", "posts:read"]);
		await expect(
			updateApiKeyForActor(actor, "key-1", { scopes: ["posts:write"] }),
		).rejects.toThrow("当前账号无权授予：posts:write");
		await expect(
			updateApiKeyForActor(actor, "key-1", {
				scopes: ["posts:read", "users:write"],
			}),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		expect(prisma.apiKey.update).not.toHaveBeenCalled();
	});

	test("rejects update scopes that exceed a standard viewer's grantable set", async () => {
		await expect(
			updateApiKeyForActor(standardViewer, "key-1", {
				scopes: ["projects:write"],
			}),
		).rejects.toThrow("当前账号无权授予：projects:write");
		expect(prisma.apiKey.update).not.toHaveBeenCalled();
	});
});

describe("revokeApiKeyForActor", () => {
	test("requires api-keys:write for api key actors", async () => {
		await expect(
			revokeApiKeyForActor(makeApiKeyActor(["api-keys:read"]), "key-1"),
		).rejects.toThrow("缺少权限：api-keys:write");
		expect(prisma.apiKey.updateMany).not.toHaveBeenCalled();
	});

	test("revokes and reports missing keys", async () => {
		await expect(revokeApiKeyForActor(ownerActor, "key-1")).resolves.toBe(true);
		expect(prisma.apiKey.updateMany).toHaveBeenCalledWith({
			where: { id: "key-1", userId: "owner-1", revokedAt: null },
			data: { revokedAt: expect.any(Date) },
		});
		prisma.apiKey.updateMany.mockResolvedValue({ count: 0 });
		await expect(revokeApiKeyForActor(ownerActor, "missing")).resolves.toBe(
			false,
		);
	});
});
