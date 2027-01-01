import {
	ANNOUNCEMENT_MCP_TOOLS,
	type AnnualMcpToolInfo,
	type McpPermission,
} from "@dam/contracts/mcp/permissions";
import type { McpAuthContext } from "@dam/contracts/mcp/types";
import {
	ANNOUNCEMENT_CHANNELS,
	ANNOUNCEMENT_KINDS,
	ANNOUNCEMENT_STATUSES,
	announcementAudienceSchema,
} from "@dam/contracts/notifications/announcement";
import { executeWithIdempotency } from "@dam/server-kit/mcp/idempotency.server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
	announcementActorFromMcp,
	cancelAnnouncement,
	createAnnouncement,
	getAnnouncementForActor,
	listAnnouncementRecipients,
	listAnnouncements,
	previewAnnouncement,
	sendAnnouncement,
	updateAnnouncement,
} from "#/modules/notifications/application/announcement.service.server";

function textResult(data: unknown) {
	return {
		content: [
			{
				type: "text" as const,
				text: JSON.stringify(data ?? null, null, 2),
			},
		],
	};
}

function errorResult(message: string) {
	return {
		content: [{ type: "text" as const, text: message }],
		isError: true,
	};
}

function hasPermission(
	auth: McpAuthContext,
	permission: McpPermission,
): boolean {
	return auth.permissions.includes(permission);
}

const idempotencyKeySchema = z
	.string()
	.trim()
	.min(8)
	.max(128)
	.optional()
	.describe(
		"幂等键（推荐写操作传入）：相同键 + 相同参数在 24 小时内重放首次结果",
	);

const idSchema = z.string().trim().min(1).max(64).describe("通知消息 ID");

const channelsSchema = z
	.array(z.enum(ANNOUNCEMENT_CHANNELS))
	.min(1)
	.max(ANNOUNCEMENT_CHANNELS.length)
	.optional()
	.describe("发送通道：in_app=站内通知，email=邮件；省略默认两者都发");

const audienceSchema = announcementAudienceSchema
	.optional()
	.describe(
		'收件人范围：{"type":"all"} 全部注册用户 / {"type":"owners"} 仅站长 / {"type":"logins","logins":["..."]} 指定登录名 / {"type":"emails","emails":["..."]} 指定邮箱',
	);

const kindSchema = z
	.enum(ANNOUNCEMENT_KINDS)
	.optional()
	.describe(
		"公告类型：release=上线通知，announcement=站点公告，maintenance=维护通知",
	);

const scheduledAtSchema = z
	.string()
	.trim()
	.min(1)
	.max(64)
	.nullable()
	.optional()
	.describe("定时发送时间（ISO 8601）；null 或省略表示立即发送");

function createToolRunner(auth: McpAuthContext) {
	return async function runTool(
		toolName: string,
		rawArgs: Record<string, unknown>,
		fn: () => Promise<unknown>,
	) {
		const info = ANNOUNCEMENT_MCP_TOOLS.find((tool) => tool.name === toolName);
		try {
			if (info?.supportsIdempotency) {
				const { idempotencyKey, ...args } = rawArgs;
				return await executeWithIdempotency({
					tokenId: auth.tokenId,
					toolName,
					idempotencyKey:
						typeof idempotencyKey === "string" ? idempotencyKey : undefined,
					args,
					run: async () => textResult(await fn()),
				});
			}
			return textResult(await fn());
		} catch (error) {
			return errorResult(
				error instanceof Error ? error.message : "tool execution failed",
			);
		}
	};
}

function toolConfig<T extends Record<string, z.ZodType>>(
	info: AnnualMcpToolInfo,
	inputSchema: T,
) {
	return {
		title: info.title,
		description: `${info.description}（所需权限：${info.permission}）`,
		inputSchema,
		annotations: {
			readOnlyHint: Boolean(info.readOnly),
			destructiveHint: Boolean(info.destructive),
			idempotentHint: info.supportsIdempotency,
			openWorldHint: true,
		},
	};
}

function getInfo(name: string): AnnualMcpToolInfo {
	const info = ANNOUNCEMENT_MCP_TOOLS.find((tool) => tool.name === name);
	if (!info) throw new Error(`unknown tool: ${name}`);
	return info;
}

function pickDefined(
	args: Record<string, unknown>,
	keys: readonly string[],
): Record<string, unknown> {
	const result: Record<string, unknown> = {};
	for (const key of keys) {
		if (args[key] !== undefined) result[key] = args[key];
	}
	return result;
}

const UPDATABLE_KEYS = [
	"title",
	"summary",
	"bodyMarkdown",
	"link",
	"kind",
	"channels",
	"audience",
	"scheduledAt",
	"aiSummary",
] as const;

export function createAnnouncementsMcpServer(auth: McpAuthContext): McpServer {
	const server = new McpServer({
		name: "dam-announcements",
		version: "1.0.0",
	});
	const runTool = createToolRunner(auth);
	const actor = announcementActorFromMcp(auth);

	if (hasPermission(auth, "announcements:read")) {
		server.registerTool(
			"list_announcements",
			toolConfig(getInfo("list_announcements"), {
				status: z
					.enum(ANNOUNCEMENT_STATUSES)
					.optional()
					.describe("按状态筛选；省略返回全部"),
				limit: z
					.number()
					.int()
					.min(1)
					.max(100)
					.optional()
					.describe("返回条数，默认 50"),
			}),
			async (args) =>
				runTool(
					"list_announcements",
					args as Record<string, unknown>,
					async () =>
						listAnnouncements(actor, {
							status: args.status,
							limit: args.limit,
						}),
				),
		);

		server.registerTool(
			"get_announcement",
			toolConfig(getInfo("get_announcement"), { id: idSchema }),
			async (args) =>
				runTool(
					"get_announcement",
					args as Record<string, unknown>,
					async () => {
						const announcement = await getAnnouncementForActor(actor, args.id);
						if (!announcement) throw new Error("通知消息不存在");
						return { announcement };
					},
				),
		);

		server.registerTool(
			"preview_announcement",
			toolConfig(getInfo("preview_announcement"), {
				title: z.string().trim().min(1).max(160),
				bodyMarkdown: z.string().trim().min(1).max(20_000),
				summary: z.string().trim().max(400).optional(),
				link: z.string().trim().max(500).optional(),
				kind: kindSchema,
				channels: channelsSchema,
				audience: audienceSchema,
				aiSummary: z.string().trim().max(4_000).optional(),
			}),
			async (args) =>
				runTool(
					"preview_announcement",
					args as Record<string, unknown>,
					async () => previewAnnouncement(actor, args),
				),
		);

		server.registerTool(
			"list_announcement_recipients",
			toolConfig(getInfo("list_announcement_recipients"), {
				id: idSchema,
				limit: z
					.number()
					.int()
					.min(1)
					.max(500)
					.optional()
					.describe("返回条数，默认 100"),
			}),
			async (args) =>
				runTool(
					"list_announcement_recipients",
					args as Record<string, unknown>,
					async () =>
						listAnnouncementRecipients(actor, args.id, { limit: args.limit }),
				),
		);
	}

	if (hasPermission(auth, "announcements:write")) {
		server.registerTool(
			"create_announcement_draft",
			toolConfig(getInfo("create_announcement_draft"), {
				title: z.string().trim().min(1).max(160),
				bodyMarkdown: z
					.string()
					.trim()
					.min(1)
					.max(20_000)
					.describe("Markdown 正文（服务端渲染并 sanitize）"),
				summary: z.string().trim().max(400).optional(),
				link: z
					.string()
					.trim()
					.max(500)
					.optional()
					.describe("站内路径（/blog）或 https 链接"),
				kind: kindSchema,
				channels: channelsSchema,
				audience: audienceSchema,
				scheduledAt: scheduledAtSchema,
				aiSummary: z
					.string()
					.trim()
					.max(4_000)
					.optional()
					.describe("AI 摘要（预留：GitHub AI 代码审查摘要）"),
				sourceRef: z
					.string()
					.trim()
					.min(1)
					.max(200)
					.optional()
					.describe("来源引用，如 GitHub commit sha"),
				dedupeKey: z
					.string()
					.trim()
					.min(1)
					.max(200)
					.optional()
					.describe("去重键；相同时返回已有通知消息"),
				publish: z
					.boolean()
					.default(false)
					.describe(
						"true 时立即发送或按 scheduledAt 定时发送（需要 announcements:send 权限）；默认仅保存草稿",
					),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"create_announcement_draft",
					args as Record<string, unknown>,
					async () => {
						if (args.publish && !hasPermission(auth, "announcements:send")) {
							throw new Error("publish=true 需要 announcements:send 权限");
						}
						const payload = pickDefined(args as Record<string, unknown>, [
							"title",
							"bodyMarkdown",
							"summary",
							"link",
							"kind",
							"channels",
							"audience",
							"scheduledAt",
							"aiSummary",
							"sourceRef",
							"dedupeKey",
						]);
						return createAnnouncement(actor, {
							...payload,
							mode: args.publish ? "publish" : "draft",
						});
					},
				),
		);

		server.registerTool(
			"update_announcement",
			toolConfig(getInfo("update_announcement"), {
				id: idSchema,
				title: z.string().trim().min(1).max(160).optional(),
				summary: z.string().trim().max(400).optional(),
				bodyMarkdown: z.string().trim().min(1).max(20_000).optional(),
				link: z.string().trim().max(500).nullable().optional(),
				kind: z.enum(ANNOUNCEMENT_KINDS).optional(),
				channels: channelsSchema,
				audience: audienceSchema,
				scheduledAt: scheduledAtSchema,
				aiSummary: z.string().trim().max(4_000).nullable().optional(),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"update_announcement",
					args as Record<string, unknown>,
					async () => {
						const payload = pickDefined(
							args as Record<string, unknown>,
							UPDATABLE_KEYS,
						);
						const announcement = await updateAnnouncement(
							actor,
							args.id,
							payload,
						);
						return { announcement };
					},
				),
		);

		server.registerTool(
			"cancel_announcement",
			toolConfig(getInfo("cancel_announcement"), {
				id: idSchema,
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"cancel_announcement",
					args as Record<string, unknown>,
					async () => ({
						announcement: await cancelAnnouncement(actor, args.id),
					}),
				),
		);
	}

	if (hasPermission(auth, "announcements:send")) {
		server.registerTool(
			"send_announcement",
			toolConfig(getInfo("send_announcement"), {
				id: idSchema,
				scheduledAt: scheduledAtSchema,
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"send_announcement",
					args as Record<string, unknown>,
					async () => ({
						announcement: await sendAnnouncement(actor, args.id, {
							...(args.scheduledAt !== undefined
								? { scheduledAt: args.scheduledAt }
								: {}),
						}),
					}),
				),
		);
	}

	return server;
}
