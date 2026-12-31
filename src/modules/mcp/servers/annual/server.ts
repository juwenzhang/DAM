import type { AnnualSectionInput } from "@dam/contracts/annual/report";
import {
	ANNUAL_MCP_TOOLS,
	type AnnualMcpToolInfo,
	getAnnualMcpToolInfo,
	type McpPermission,
} from "@dam/contracts/mcp/permissions";
import type { McpAuthContext } from "@dam/contracts/mcp/types";
import { executeWithIdempotency } from "@dam/server-kit/mcp/idempotency.server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
	createAnnualReport,
	deleteAnnualReport,
	findAnnualReportByYear,
	listAllAnnualReports,
	listPublishedAnnualReports,
	publishAnnualReport,
	updateAnnualReport,
	upsertAnnualSection,
} from "#/modules/annual/application/report.service.server";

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

function assertPermission(
	auth: McpAuthContext,
	permission: McpPermission,
): void {
	if (!hasPermission(auth, permission)) {
		throw new Error(`缺少 MCP 权限：${permission}`);
	}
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

const yearSchema = z
	.number()
	.int("year 必须是整数")
	.min(2000)
	.max(2100)
	.describe("年度总结年份，例如 2026");

const visibilitySchema = z
	.enum(["public", "private"])
	.optional()
	.describe("可见性：public 公开，private 仅站长可见");

const annualItemSchema = z.object({
	title: z
		.string()
		.trim()
		.min(1)
		.describe("条目标题；metrics 板块可直接填指标值"),
	description: z.string().optional().describe("条目说明"),
	date: z.string().optional().describe("事件日期 YYYY-MM-DD"),
	month: z.number().int().min(1).max(12).optional().describe("时间线月份 1-12"),
	link: z.string().optional().describe("相关链接"),
	image: z.string().optional().describe("图片路径或 URL"),
	tags: z.array(z.string()).optional().describe("标签数组"),
});

const annualSectionSchema = z.object({
	key: z
		.string()
		.trim()
		.min(1)
		.describe("板块 key，小写字母数字与连字符，如 summary"),
	kind: z
		.string()
		.optional()
		.describe(
			"板块类型：overview / summary / doings / feelings / plans / timeline / metrics / reflection / photos / closing / custom",
		),
	title: z.string().trim().min(1).describe("板块标题"),
	titleEn: z.string().optional().describe("英文板块标题"),
	body: z.string().optional().describe("Markdown 正文"),
	bodyEn: z.string().optional().describe("英文 Markdown 正文"),
	items: z.array(annualItemSchema).optional().describe("结构化条目"),
	visibility: z
		.enum(["public", "private"])
		.optional()
		.describe("板块可见性，private 仅站长可见"),
	order: z.number().int().min(0).optional().describe("排序序号，越小越靠前"),
});

function createToolRunner(auth: McpAuthContext) {
	return async function runTool(
		toolName: string,
		rawArgs: Record<string, unknown>,
		fn: () => Promise<unknown>,
	) {
		const info = getAnnualMcpToolInfo(toolName);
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

function createAnnualMcpServerInner(auth: McpAuthContext): McpServer {
	const server = new McpServer({
		name: "dam-annual",
		version: "1.0.0",
	});
	const runTool = createToolRunner(auth);
	const toolInfo = new Map(ANNUAL_MCP_TOOLS.map((tool) => [tool.name, tool]));
	const getInfo = (name: string): AnnualMcpToolInfo => {
		const info = toolInfo.get(name);
		if (!info) throw new Error(`unknown tool: ${name}`);
		return info;
	};

	if (hasPermission(auth, "annual:read")) {
		server.registerTool(
			"list_annual_reports",
			toolConfig(getInfo("list_annual_reports"), {
				includeDrafts: z
					.boolean()
					.optional()
					.describe(
						"includeDrafts=true 返回草稿与私密年度总结（需要 annual:read_draft）",
					),
			}),
			async (args) =>
				runTool(
					"list_annual_reports",
					args as Record<string, unknown>,
					async () => {
						if (args.includeDrafts) {
							assertPermission(auth, "annual:read_draft");
							const reports = await listAllAnnualReports();
							return { total: reports.length, scope: "admin", reports };
						}
						const reports = await listPublishedAnnualReports();
						return { total: reports.length, scope: "public", reports };
					},
				),
		);

		server.registerTool(
			"get_annual_report",
			toolConfig(getInfo("get_annual_report"), {
				year: yearSchema,
				includeDrafts: z
					.boolean()
					.optional()
					.describe("允许读取草稿与私密板块（需要 annual:read_draft）"),
			}),
			async (args) =>
				runTool(
					"get_annual_report",
					args as Record<string, unknown>,
					async () => {
						const includeDrafts = Boolean(args.includeDrafts);
						if (includeDrafts) assertPermission(auth, "annual:read_draft");
						const report = await findAnnualReportByYear(args.year, {
							includeDrafts,
							includePrivateSections: includeDrafts,
						});
						if (!report) {
							throw new Error(
								`${args.year} 年度总结不存在或未发布（草稿请传 includeDrafts=true 并具备 annual:read_draft）`,
							);
						}
						return report;
					},
				),
		);
	}

	if (hasPermission(auth, "annual:write")) {
		server.registerTool(
			"create_annual_report",
			toolConfig(getInfo("create_annual_report"), {
				year: yearSchema,
				title: z.string().trim().min(1).max(200).describe("年度总结标题"),
				titleEn: z.string().trim().max(200).optional().describe("英文标题"),
				summary: z
					.string()
					.trim()
					.max(4000)
					.optional()
					.describe("年度一句话 / 摘要"),
				summaryEn: z.string().trim().max(4000).optional().describe("英文摘要"),
				keywords: z
					.union([z.array(z.string()), z.string()])
					.optional()
					.describe("年度关键词数组或逗号分隔字符串"),
				coverImagePath: z
					.string()
					.optional()
					.describe("封面图 ImageKit 路径或 URL"),
				visibility: visibilitySchema,
				sections: z
					.array(annualSectionSchema)
					.optional()
					.describe(
						"板块列表，建议包含 summary / doings / feelings / plans / timeline 等",
					),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"create_annual_report",
					args as Record<string, unknown>,
					async () => {
						const keywords =
							typeof args.keywords === "string"
								? args.keywords.split(/[,，\s]+/)
								: args.keywords;
						return createAnnualReport(
							{
								year: args.year,
								title: args.title,
								titleEn: args.titleEn,
								summary: args.summary,
								summaryEn: args.summaryEn,
								keywords: keywords
									?.map((item: string) => item.trim())
									.filter(Boolean),
								coverImagePath: args.coverImagePath,
								visibility: args.visibility,
								sections: args.sections as AnnualSectionInput[] | undefined,
							},
							auth.user.githubLogin,
						);
					},
				),
		);

		server.registerTool(
			"update_annual_report",
			toolConfig(getInfo("update_annual_report"), {
				year: yearSchema,
				title: z.string().trim().min(1).max(200).optional(),
				titleEn: z.string().trim().max(200).optional(),
				summary: z.string().trim().max(4000).optional(),
				summaryEn: z.string().trim().max(4000).optional(),
				keywords: z.union([z.array(z.string()), z.string()]).optional(),
				coverImagePath: z.string().nullable().optional(),
				visibility: visibilitySchema,
				sections: z
					.array(annualSectionSchema)
					.optional()
					.describe(
						"传入时会整体替换全部板块；只想改单个板块请用 upsert_annual_section",
					),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"update_annual_report",
					args as Record<string, unknown>,
					async () => {
						const keywords =
							typeof args.keywords === "string"
								? args.keywords.split(/[,，\s]+/)
								: args.keywords;
						const hasChanges = [
							args.title,
							args.titleEn,
							args.summary,
							args.summaryEn,
							args.keywords,
							args.coverImagePath,
							args.visibility,
							args.sections,
						].some((value) => value !== undefined);
						if (!hasChanges) {
							throw new Error("至少需要提供一个要更新的字段");
						}
						return updateAnnualReport(args.year, {
							title: args.title,
							titleEn: args.titleEn,
							summary: args.summary,
							summaryEn: args.summaryEn,
							keywords: keywords
								?.map((item: string) => item.trim())
								.filter(Boolean),
							coverImagePath: args.coverImagePath,
							visibility: args.visibility,
							sections: args.sections as AnnualSectionInput[] | undefined,
						});
					},
				),
		);

		server.registerTool(
			"upsert_annual_section",
			toolConfig(getInfo("upsert_annual_section"), {
				year: yearSchema,
				key: z
					.string()
					.trim()
					.min(1)
					.describe("板块 key，小写字母数字与连字符"),
				kind: z
					.string()
					.optional()
					.describe(
						"板块类型，如 summary / doings / feelings / plans / timeline / metrics",
					),
				title: z.string().trim().min(1).describe("板块标题"),
				titleEn: z.string().optional().describe("英文标题"),
				body: z.string().optional().describe("Markdown 正文"),
				bodyEn: z.string().optional().describe("英文 Markdown 正文"),
				items: z.array(annualItemSchema).optional().describe("结构化条目"),
				visibility: z.enum(["public", "private"]).optional(),
				order: z.number().int().min(0).optional(),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"upsert_annual_section",
					args as Record<string, unknown>,
					async () => {
						return upsertAnnualSection(args.year, {
							key: args.key,
							kind: args.kind as AnnualSectionInput["kind"],
							title: args.title,
							titleEn: args.titleEn,
							body: args.body,
							bodyEn: args.bodyEn,
							items: args.items,
							visibility: args.visibility,
							order: args.order,
						});
					},
				),
		);
	}

	if (hasPermission(auth, "annual:publish")) {
		server.registerTool(
			"publish_annual_report",
			toolConfig(getInfo("publish_annual_report"), {
				year: yearSchema,
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"publish_annual_report",
					args as Record<string, unknown>,
					async () => {
						return publishAnnualReport(args.year);
					},
				),
		);
	}

	if (hasPermission(auth, "annual:delete")) {
		server.registerTool(
			"delete_annual_report",
			toolConfig(getInfo("delete_annual_report"), {
				year: yearSchema,
				confirm: z.boolean().describe("必须显式传 true 才会删除"),
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"delete_annual_report",
					args as Record<string, unknown>,
					async () => {
						if (!args.confirm) {
							throw new Error("删除年度总结需要显式传 confirm=true");
						}
						return deleteAnnualReport(args.year);
					},
				),
		);
	}

	return server;
}

export function createAnnualMcpServer(auth: McpAuthContext): McpServer {
	return createAnnualMcpServerInner(auth);
}
