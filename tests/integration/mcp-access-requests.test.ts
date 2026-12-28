import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock(
	"#/modules/notifications/application/notification.service.server",
	() => ({
		createNotification: rstest.fn(),
		notifyOwners: rstest.fn(),
	}),
);

rstest.mock("#/modules/mcp/infrastructure/tokens.server", () => ({
	ensureMcpUserForUser: rstest.fn(),
}));

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	McpRequestStatus,
	NotificationType,
} from "@dam/server-kit/generated/prisma/client";
import { createAccessRequestForActor } from "#/modules/mcp/application/access.service.server";
import {
	createAccessRequest,
	listAccessRequestsForOwner,
	listMyAccessRequests,
	reviewAccessRequest,
} from "#/modules/mcp/infrastructure/requests.server";
import { ensureMcpUserForUser } from "#/modules/mcp/infrastructure/tokens.server";
import {
	createNotification,
	notifyOwners,
} from "#/modules/notifications/application/notification.service.server";
import {
	emptyActor,
	ownerActor,
	standardViewer,
} from "../helpers/api-v1-route";

const createNotificationMock = rstest.mocked(createNotification);
const notifyOwnersMock = rstest.mocked(notifyOwners);
const ensureMcpUserForUserMock = rstest.mocked(ensureMcpUserForUser);
const getPrismaMock = rstest.mocked(getPrisma);

interface PrismaMock {
	user: { findUnique: ReturnType<typeof rstest.fn> };
	mcpAccessRequest: {
		findUnique: ReturnType<typeof rstest.fn>;
		findUniqueOrThrow: ReturnType<typeof rstest.fn>;
		findMany: ReturnType<typeof rstest.fn>;
		count: ReturnType<typeof rstest.fn>;
		create: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
	};
	mcpUser: { update: ReturnType<typeof rstest.fn> };
	$transaction: ReturnType<typeof rstest.fn>;
}

function createPrismaMock(): PrismaMock {
	const prisma: PrismaMock = {
		user: { findUnique: rstest.fn() },
		mcpAccessRequest: {
			findUnique: rstest.fn(),
			findUniqueOrThrow: rstest.fn(),
			findMany: rstest.fn(),
			count: rstest.fn(),
			create: rstest.fn(),
			update: rstest.fn(),
		},
		mcpUser: { update: rstest.fn() },
		$transaction: rstest.fn(),
	};
	prisma.mcpAccessRequest.update.mockResolvedValue({});
	prisma.mcpUser.update.mockResolvedValue({});
	prisma.$transaction.mockImplementation((operations: unknown[]) =>
		Promise.all(operations),
	);
	return prisma;
}

const requester = {
	id: "user-1",
	githubLogin: "alice",
	name: "Alice",
	avatarUrl: null,
	email: "alice@example.com",
};

function accessRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "req-1",
		requesterUserId: "user-1",
		requestedPermissions: ["posts:write", "bogus"],
		reason: "Need to publish posts",
		status: McpRequestStatus.PENDING,
		reviewNote: null as string | null,
		reviewerUserId: null as string | null,
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		reviewedAt: null as Date | null,
		requester,
		...overrides,
	};
}

describe("MCP access requests", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		prisma.user.findUnique.mockResolvedValue({
			id: "user-1",
			name: "Alice",
			githubLogin: "alice",
			githubId: "gh-1",
		});
		prisma.mcpAccessRequest.count.mockResolvedValue(0);
		prisma.mcpAccessRequest.findMany.mockResolvedValue([]);
		prisma.mcpAccessRequest.create.mockImplementation(
			async ({ data }: { data: Record<string, unknown> }) => ({
				...accessRow(),
				...data,
				reviewNote: null,
				reviewedAt: null,
				requester,
			}),
		);
		prisma.mcpAccessRequest.findUnique.mockResolvedValue(null);
		prisma.mcpAccessRequest.findUniqueOrThrow.mockResolvedValue(accessRow());
		ensureMcpUserForUserMock.mockResolvedValue({
			id: "mcp-1",
			permissions: ["posts:read"],
		} as never);
		createNotificationMock.mockResolvedValue({ id: "n-1" } as never);
		notifyOwnersMock.mockResolvedValue({ id: "n-2" } as never);
	});

	test("createAccessRequest validates actor, user, permissions, reason and pending duplicates", async () => {
		await expect(
			createAccessRequest(emptyActor(), {
				permissions: ["posts:write"],
				reason: "need to edit",
			}),
		).rejects.toBeInstanceOf(ActorForbiddenError);

		await expect(
			createAccessRequest(
				{ ...standardViewer, userId: undefined, identityId: "gh-1" },
				{ permissions: ["posts:write"], reason: "need to edit" },
			),
		).rejects.toThrow("请先登录后再申请权限");

		prisma.user.findUnique.mockResolvedValueOnce(null);
		await expect(
			createAccessRequest(standardViewer, {
				permissions: ["posts:write"],
				reason: "need to edit",
			}),
		).rejects.toThrow("请先登录后再申请权限");

		await expect(
			createAccessRequest(standardViewer, {
				permissions: ["bogus"],
				reason: "need to edit",
			}),
		).rejects.toThrow("未知权限：bogus");
		await expect(
			createAccessRequest(standardViewer, { permissions: [], reason: "need" }),
		).rejects.toThrow("请至少选择一项申请权限");
		await expect(
			createAccessRequest(standardViewer, {
				permissions: ["posts:write"],
				reason: " hi ",
			}),
		).rejects.toThrow("请填写申请理由（至少 4 个字符）");
		await expect(
			createAccessRequest(standardViewer, {
				permissions: ["posts:write"],
				reason: "x".repeat(501),
			}),
		).rejects.toThrow("申请理由最长 500 个字符");

		prisma.mcpAccessRequest.count.mockResolvedValueOnce(1);
		await expect(
			createAccessRequest(standardViewer, {
				permissions: ["posts:write"],
				reason: "need to edit",
			}),
		).rejects.toThrow("你已有一条待审批的权限申请");
		expect(prisma.mcpAccessRequest.create).not.toHaveBeenCalled();
	});

	test("createAccessRequest persists normalized permissions and notifies owners", async () => {
		const result = await createAccessRequest(standardViewer, {
			permissions: ["posts:write", "posts:read", "posts:write"],
			reason: "  need access  ",
		});
		expect(prisma.mcpAccessRequest.count).toHaveBeenCalledWith({
			where: { requesterUserId: "user-1", status: McpRequestStatus.PENDING },
		});
		expect(prisma.mcpAccessRequest.create).toHaveBeenCalledWith({
			data: {
				requesterUserId: "user-1",
				requestedPermissions: ["posts:write", "posts:read"],
				reason: "need access",
			},
			include: {
				requester: {
					select: {
						githubLogin: true,
						name: true,
						avatarUrl: true,
						email: true,
					},
				},
			},
		});
		expect(result).toMatchObject({
			id: "req-1",
			status: "pending",
			requestedPermissions: ["posts:write", "posts:read"],
			requester: { login: "alice", name: "Alice" },
		});
		expect(notifyOwnersMock).toHaveBeenCalledWith(
			expect.objectContaining({
				type: NotificationType.PERMISSION_REQUESTED,
				link: "/account/mcp/permissions",
				actorUserId: "user-1",
				dedupeKey: "permission-requested:req-1",
			}),
		);

		notifyOwnersMock.mockRejectedValueOnce(new Error("notify failed"));
		await expect(
			createAccessRequest(standardViewer, {
				permissions: ["posts:write"],
				reason: "need access",
			}),
		).resolves.toMatchObject({ id: "req-1" });
	});

	test("list helpers map statuses and delegate via access service", async () => {
		prisma.mcpAccessRequest.findMany.mockResolvedValue([
			accessRow(),
			accessRow({
				id: "approved",
				status: McpRequestStatus.APPROVED,
				reviewedAt: new Date(),
			}),
			accessRow({ id: "rejected", status: McpRequestStatus.REJECTED }),
			accessRow({ id: "cancelled", status: McpRequestStatus.CANCELLED }),
		]);

		const mine = await listMyAccessRequests("user-1");
		expect(prisma.mcpAccessRequest.findMany).toHaveBeenCalledWith({
			where: { requesterUserId: "user-1" },
			orderBy: { createdAt: "desc" },
			take: 10,
			include: expect.any(Object),
		});
		expect(mine.map((item) => item.status)).toEqual([
			"pending",
			"approved",
			"rejected",
			"cancelled",
		]);

		await listAccessRequestsForOwner();
		expect(prisma.mcpAccessRequest.findMany).toHaveBeenLastCalledWith({
			orderBy: [{ status: "asc" }, { createdAt: "desc" }],
			take: 50,
			include: expect.any(Object),
		});

		await expect(
			createAccessRequestForActor(standardViewer, {
				permissions: ["posts:write"],
				reason: "need access",
			}),
		).resolves.toMatchObject({ id: "req-1" });
	});

	test("reviewAccessRequest validates owner, userId, existence and pending state", async () => {
		await expect(
			reviewAccessRequest(standardViewer, { id: "req-1", action: "approve" }),
		).rejects.toBeInstanceOf(ActorForbiddenError);
		await expect(
			reviewAccessRequest(
				{ ...ownerActor, userId: undefined },
				{ id: "req-1", action: "approve" },
			),
		).rejects.toBeInstanceOf(ActorForbiddenError);

		await expect(
			reviewAccessRequest(ownerActor, { id: "missing", action: "approve" }),
		).rejects.toThrow("申请记录不存在");

		prisma.mcpAccessRequest.findUnique.mockResolvedValueOnce(
			accessRow({ status: McpRequestStatus.APPROVED }),
		);
		await expect(
			reviewAccessRequest(ownerActor, { id: "req-1", action: "approve" }),
		).rejects.toThrow("该申请已被处理");
		expect(prisma.$transaction).not.toHaveBeenCalled();
	});

	test("approve merges permissions, runs transaction and notifies requester", async () => {
		prisma.mcpAccessRequest.findUnique.mockResolvedValue(accessRow());
		prisma.mcpAccessRequest.findUniqueOrThrow.mockResolvedValue(
			accessRow({
				status: McpRequestStatus.APPROVED,
				reviewNote: "LGTM",
				reviewedAt: new Date("2026-01-02T00:00:00.000Z"),
			}),
		);

		const result = await reviewAccessRequest(ownerActor, {
			id: "req-1",
			action: "approve",
			note: "  LGTM  ",
		});

		expect(ensureMcpUserForUserMock).toHaveBeenCalledWith(
			expect.objectContaining({ githubLogin: "alice" }),
		);
		expect(prisma.$transaction).toHaveBeenCalledTimes(1);
		expect(prisma.mcpAccessRequest.update).toHaveBeenCalledWith({
			where: { id: "req-1" },
			data: {
				status: McpRequestStatus.APPROVED,
				reviewerUserId: "owner-1",
				reviewedAt: expect.any(Date),
				reviewNote: "LGTM",
			},
		});
		expect(prisma.mcpUser.update).toHaveBeenCalledWith({
			where: { id: "mcp-1" },
			data: { permissions: ["posts:read", "posts:write"] },
		});
		expect(createNotificationMock).toHaveBeenCalledWith(
			expect.objectContaining({
				recipientUserId: "user-1",
				type: NotificationType.PERMISSION_APPROVED,
				link: "/account/mcp/permissions",
				actorUserId: "owner-1",
				dedupeKey: "permission-approved:req-1",
			}),
		);
		expect(result).toMatchObject({
			id: "req-1",
			status: "approved",
			reviewNote: "LGTM",
		});
	});

	test("reject updates request without touching MCP permissions and swallows notification failures", async () => {
		prisma.mcpAccessRequest.findUnique.mockResolvedValue(accessRow());
		createNotificationMock.mockRejectedValue(new Error("notify down"));
		prisma.mcpAccessRequest.findUniqueOrThrow.mockResolvedValue(
			accessRow({
				status: McpRequestStatus.REJECTED,
				reviewNote: "需要补充说明",
				reviewedAt: new Date("2026-01-02T00:00:00.000Z"),
			}),
		);

		const result = await reviewAccessRequest(ownerActor, {
			id: "req-1",
			action: "reject",
			note: "需要补充说明",
		});

		expect(prisma.mcpAccessRequest.update).toHaveBeenCalledWith({
			where: { id: "req-1" },
			data: {
				status: McpRequestStatus.REJECTED,
				reviewerUserId: "owner-1",
				reviewedAt: expect.any(Date),
				reviewNote: "需要补充说明",
			},
		});
		expect(prisma.$transaction).not.toHaveBeenCalled();
		expect(createNotificationMock).toHaveBeenCalledWith(
			expect.objectContaining({
				recipientUserId: "user-1",
				type: NotificationType.PERMISSION_REJECTED,
				link: "/account/mcp/permissions",
				dedupeKey: "permission-rejected:req-1",
			}),
		);
		expect(result).toMatchObject({
			id: "req-1",
			status: "rejected",
			reviewNote: "需要补充说明",
		});
	});
});
