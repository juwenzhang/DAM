import {
	type Actor,
	assertOwnerActor,
	assertSignedInActor,
	requireActorUserId,
} from "@dam/contracts/auth/actor";
import {
	MCP_PERMISSIONS,
	type McpPermission,
	normalizePermissionList,
} from "@dam/contracts/mcp/permissions";
import type { McpAccessRequestView } from "@dam/contracts/mcp/types";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	type McpAccessRequest,
	McpRequestStatus,
	NotificationType,
} from "@dam/server-kit/generated/prisma/client";
import {
	createNotification,
	notifyOwners,
} from "#/modules/notifications/application/notification.service.server";
import { ensureMcpUserForUser } from "./tokens.server";

function mapStatus(status: McpRequestStatus): McpAccessRequestView["status"] {
	if (status === McpRequestStatus.APPROVED) return "approved";
	if (status === McpRequestStatus.REJECTED) return "rejected";
	if (status === McpRequestStatus.CANCELLED) return "cancelled";
	return "pending";
}

function toView(
	row: McpAccessRequest & {
		requester: {
			githubLogin: string;
			name: string;
			avatarUrl: string | null;
			email: string | null;
		};
	},
): McpAccessRequestView {
	return {
		id: row.id,
		requester: {
			login: row.requester.githubLogin,
			name: row.requester.name,
			avatarUrl: row.requester.avatarUrl,
			email: row.requester.email,
		},
		requestedPermissions: normalizePermissionList(row.requestedPermissions),
		reason: row.reason,
		status: mapStatus(row.status),
		reviewNote: row.reviewNote,
		createdAt: row.createdAt.toISOString(),
		reviewedAt: row.reviewedAt?.toISOString() ?? null,
	};
}

const requesterSelect = {
	select: {
		githubLogin: true,
		name: true,
		avatarUrl: true,
		email: true,
	},
} as const;

export async function createAccessRequest(
	actor: Actor,
	input: { permissions: string[]; reason: string },
): Promise<McpAccessRequestView> {
	assertSignedInActor(actor, "请先登录后再申请权限");
	const userId = requireActorUserId(actor, "请先登录后再申请权限");
	const prisma = getPrisma();
	const user = await prisma.user.findUnique({ where: { id: userId } });
	if (!user) throw new Error("请先登录后再申请权限");

	const unknown = input.permissions.filter(
		(permission) => !MCP_PERMISSIONS.includes(permission as McpPermission),
	);
	if (unknown.length > 0) {
		throw new Error(`未知权限：${unknown.join(", ")}`);
	}
	const permissions = normalizePermissionList(input.permissions);
	if (permissions.length === 0) {
		throw new Error("请至少选择一项申请权限");
	}
	const reason = input.reason.trim();
	if (reason.length < 4) throw new Error("请填写申请理由（至少 4 个字符）");
	if (reason.length > 500) throw new Error("申请理由最长 500 个字符");

	const pending = await prisma.mcpAccessRequest.count({
		where: { requesterUserId: user.id, status: McpRequestStatus.PENDING },
	});
	if (pending > 0) {
		throw new Error("你已有一条待审批的权限申请，请等待站长处理");
	}

	const created = await prisma.mcpAccessRequest.create({
		data: {
			requesterUserId: user.id,
			requestedPermissions: permissions,
			reason,
		},
		include: { requester: requesterSelect },
	});

	await notifyOwners({
		type: NotificationType.PERMISSION_REQUESTED,
		title: `新的权限申请：${user.name}`,
		body: `申请人：${user.name}（@${user.githubLogin}）\n申请权限：${permissions.join(", ")}\n申请理由：${reason}`,
		link: "/account/mcp/permissions",
		actorUserId: user.id,
		metadata: { requestId: created.id },
		dedupeKey: `permission-requested:${created.id}`,
	}).catch(() => {});

	return toView(created);
}

export async function listMyAccessRequests(
	userId: string,
): Promise<McpAccessRequestView[]> {
	const prisma = getPrisma();
	const rows = await prisma.mcpAccessRequest.findMany({
		where: { requesterUserId: userId },
		orderBy: { createdAt: "desc" },
		take: 10,
		include: { requester: requesterSelect },
	});
	return rows.map(toView);
}

export async function listAccessRequestsForOwner(): Promise<
	McpAccessRequestView[]
> {
	const prisma = getPrisma();
	const rows = await prisma.mcpAccessRequest.findMany({
		orderBy: [{ status: "asc" }, { createdAt: "desc" }],
		take: 50,
		include: { requester: requesterSelect },
	});
	return rows.map(toView);
}

export async function reviewAccessRequest(
	actor: Actor,
	input: { id: string; action: "approve" | "reject"; note?: string },
): Promise<McpAccessRequestView> {
	assertOwnerActor(actor, "仅站点所有者可审批权限申请");
	const reviewerUserId = requireActorUserId(actor, "请先登录");

	const prisma = getPrisma();
	const request = await prisma.mcpAccessRequest.findUnique({
		where: { id: input.id },
		include: { requester: true },
	});
	if (!request) throw new Error("申请记录不存在");
	if (request.status !== McpRequestStatus.PENDING) {
		throw new Error("该申请已被处理");
	}

	const note = input.note?.trim().slice(0, 500) || null;
	const reviewedAt = new Date();
	const permissions = normalizePermissionList(request.requestedPermissions);

	if (input.action === "approve") {
		const profile = await ensureMcpUserForUser(request.requester);
		const existing = normalizePermissionList(profile.permissions);
		const merged = Array.from(new Set([...existing, ...permissions]));
		await prisma.$transaction([
			prisma.mcpAccessRequest.update({
				where: { id: request.id },
				data: {
					status: McpRequestStatus.APPROVED,
					reviewerUserId,
					reviewedAt,
					reviewNote: note,
				},
			}),
			prisma.mcpUser.update({
				where: { id: profile.id },
				data: { permissions: merged },
			}),
		]);
		await createNotification({
			recipientUserId: request.requester.id,
			type: NotificationType.PERMISSION_APPROVED,
			title: "MCP 权限申请已通过",
			body: `你申请的权限已开通：${permissions.join(", ")}${note ? `\n站长备注：${note}` : ""}`,
			link: "/account/mcp/permissions",
			actorUserId: reviewerUserId,
			metadata: { requestId: request.id },
			dedupeKey: `permission-approved:${request.id}`,
		}).catch(() => {});
	} else {
		await prisma.mcpAccessRequest.update({
			where: { id: request.id },
			data: {
				status: McpRequestStatus.REJECTED,
				reviewerUserId,
				reviewedAt,
				reviewNote: note,
			},
		});
		await createNotification({
			recipientUserId: request.requester.id,
			type: NotificationType.PERMISSION_REJECTED,
			title: "MCP 权限申请未通过",
			body: `你申请的权限未通过：${permissions.join(", ")}${note ? `\n站长备注：${note}` : ""}`,
			link: "/account/mcp/permissions",
			actorUserId: reviewerUserId,
			metadata: { requestId: request.id },
			dedupeKey: `permission-rejected:${request.id}`,
		}).catch(() => {});
	}

	const updated = await prisma.mcpAccessRequest.findUniqueOrThrow({
		where: { id: request.id },
		include: { requester: requesterSelect },
	});
	return toView(updated);
}
