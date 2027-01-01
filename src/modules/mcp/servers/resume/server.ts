import {
	type AnnualMcpToolInfo,
	type McpPermission,
	RESUME_MCP_TOOLS,
} from "@dam/contracts/mcp/permissions";
import type { McpAuthContext } from "@dam/contracts/mcp/types";
import type { ResumeLocale } from "@dam/domain/resume/ats";
import { buildAtsText, validateAtsResume } from "@dam/domain/resume/ats";
import {
	renderResumeHtml,
	serializeResumeMarkdown,
} from "@dam/domain/resume/export";
import {
	applyResumeSectionExample,
	RESUME_SLASH_COMMANDS,
} from "@dam/domain/resume/markdown";
import {
	createDefaultWorkspace,
	createEntryId,
	RESUME_AUDIENCES,
	RESUME_SECTION_IDS,
	type ResumeEntry,
	type ResumeEntryListKey,
	type ResumeSectionId,
	type ResumeWorkspace,
} from "@dam/domain/resume/resume";
import {
	getResumeAudienceGuide,
	getResumeSectionGuide,
} from "@dam/domain/resume/sop";
import { executeWithIdempotency } from "@dam/server-kit/mcp/idempotency.server";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
	getResumeDraft,
	isResumeDraftStorageReady,
	resumeDraftOwnerKey,
	saveResumeDraft,
} from "#/modules/resume/application/draft.service.server";
import { parseResumeWorkspace } from "#/modules/resume/model/parse";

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

const localeSchema = z
	.enum(["zh-CN", "en"])
	.default("zh-CN")
	.describe("语言：zh-CN 或 en");

const workspaceSchema = z
	.record(z.string(), z.unknown())
	.describe(
		"完整 ResumeWorkspace（data / template / skillsMode / audience / sectionOrder）；省略时使用当前服务端草稿",
	);

const resumeEntrySchema = z.object({
	title: z.string().default(""),
	subtitle: z.string().default(""),
	date: z.string().default(""),
	detail: z.string().default(""),
});

function entryListKey(sectionId: ResumeSectionId): ResumeEntryListKey | null {
	switch (sectionId) {
		case "experience":
			return "experience";
		case "internship":
			return "internships";
		case "projects":
			return "projects";
		case "education":
			return "education";
		default:
			return null;
	}
}

function ownerKey(auth: McpAuthContext): string {
	return resumeDraftOwnerKey(auth.user.githubLogin || auth.user.id);
}

async function loadWorkspace(auth: McpAuthContext): Promise<{
	workspace: ResumeWorkspace;
	hasDraft: boolean;
}> {
	const draft = await getResumeDraft(ownerKey(auth));
	return {
		workspace: draft ?? createDefaultWorkspace(),
		hasDraft: Boolean(draft),
	};
}

function resolveWorkspaceArg(raw: unknown): ResumeWorkspace | null {
	return parseResumeWorkspace(raw);
}

function createToolRunner(auth: McpAuthContext) {
	return async function runTool(
		toolName: string,
		rawArgs: Record<string, unknown>,
		fn: () => Promise<unknown>,
	) {
		const info = RESUME_MCP_TOOLS.find((tool) => tool.name === toolName);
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
	const info = RESUME_MCP_TOOLS.find((tool) => tool.name === name);
	if (!info) throw new Error(`unknown tool: ${name}`);
	return info;
}

export function createResumeMcpServer(auth: McpAuthContext): McpServer {
	const server = new McpServer({
		name: "dam-resume",
		version: "1.0.0",
	});
	const runTool = createToolRunner(auth);

	if (hasPermission(auth, "resume:read")) {
		server.registerTool(
			"get_resume_draft",
			toolConfig(getInfo("get_resume_draft"), {}),
			async () =>
				runTool("get_resume_draft", {}, async () => {
					const { workspace, hasDraft } = await loadWorkspace(auth);
					return {
						ownerKey: ownerKey(auth),
						storageReady: isResumeDraftStorageReady(),
						hasDraft,
						workspace,
					};
				}),
		);

		server.registerTool(
			"get_resume_writing_guide",
			toolConfig(getInfo("get_resume_writing_guide"), {
				audience: z
					.enum(RESUME_AUDIENCES)
					.default("campus")
					.describe("campus=校招，experienced=社招"),
				locale: localeSchema,
				section: z
					.enum(RESUME_SECTION_IDS)
					.optional()
					.describe("只返回单个板块的 SOP 与案例；省略则返回全部板块"),
			}),
			async (args) =>
				runTool(
					"get_resume_writing_guide",
					args as Record<string, unknown>,
					async () => {
						const overview = getResumeAudienceGuide(
							args.audience,
							args.locale as ResumeLocale,
						);
						const sections = args.section
							? [args.section]
							: [...RESUME_SECTION_IDS];
						return {
							overview,
							sections: sections.map((id) =>
								getResumeSectionGuide(
									id,
									args.audience,
									args.locale as ResumeLocale,
								),
							),
							commands: RESUME_SLASH_COMMANDS.map((command) => ({
								command: command.command,
								label: command.label[args.locale as ResumeLocale],
								description: command.description[args.locale as ResumeLocale],
							})),
						};
					},
				),
		);

		server.registerTool(
			"check_resume_ats",
			toolConfig(getInfo("check_resume_ats"), {
				workspace: workspaceSchema.optional(),
				locale: localeSchema,
				pageCount: z
					.number()
					.int()
					.min(1)
					.max(10)
					.default(1)
					.describe("预估页数，用于页数检查"),
			}),
			async (args) =>
				runTool(
					"check_resume_ats",
					args as Record<string, unknown>,
					async () => {
						const workspace = args.workspace
							? resolveWorkspaceArg(args.workspace)
							: (await loadWorkspace(auth)).workspace;
						if (!workspace) throw new Error("workspace 格式不合法");
						return validateAtsResume(
							workspace.data,
							workspace.sectionOrder,
							workspace.skillsMode,
							args.pageCount,
							args.locale as ResumeLocale,
						);
					},
				),
		);
	}

	if (hasPermission(auth, "resume:write")) {
		server.registerTool(
			"save_resume_draft",
			toolConfig(getInfo("save_resume_draft"), {
				workspace: workspaceSchema,
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"save_resume_draft",
					args as Record<string, unknown>,
					async () => {
						const parsed = resolveWorkspaceArg(args.workspace);
						if (!parsed) throw new Error("workspace 格式不合法");
						const saved = await saveResumeDraft(ownerKey(auth), parsed);
						if (!saved)
							throw new Error("服务端草稿保存失败（请检查数据库配置）");
						return { saved: true, ownerKey: ownerKey(auth), workspace: parsed };
					},
				),
		);

		server.registerTool(
			"update_resume_section",
			toolConfig(getInfo("update_resume_section"), {
				section: z
					.enum(RESUME_SECTION_IDS)
					.describe("要更新的板块 ID，如 summary / internship / projects"),
				text: z
					.string()
					.optional()
					.describe(
						"Markdown 文本：基本信息用「姓名：…」，技能用「- 分组：…」，经历列表用「## 公司 | 职位 | 时间」+ 要点",
					),
				entries: z
					.array(resumeEntrySchema)
					.optional()
					.describe("结构化条目数组，仅用于经历列表板块"),
				mode: z
					.enum(["append", "replace"])
					.default("replace")
					.describe("entries 模式：replace 替换该板块全部条目，append 追加"),
				locale: localeSchema,
				idempotencyKey: idempotencyKeySchema,
			}),
			async (args) =>
				runTool(
					"update_resume_section",
					args as Record<string, unknown>,
					async () => {
						if (!args.text && !args.entries) {
							throw new Error("至少需要传入 text 或 entries");
						}
						const { workspace } = await loadWorkspace(auth);
						const listKey = entryListKey(args.section);
						let next = workspace;

						if (args.entries && listKey) {
							const entries: ResumeEntry[] = args.entries.map((item) => ({
								id: createEntryId(),
								title: item.title,
								subtitle: item.subtitle,
								date: item.date,
								detail: item.detail,
							}));
							next = {
								...workspace,
								data: {
									...workspace.data,
									[listKey]:
										args.mode === "append"
											? [...workspace.data[listKey], ...entries]
											: entries,
								},
							};
						} else if (args.text) {
							next = applyResumeSectionExample(
								workspace,
								args.section,
								args.text,
								args.locale as ResumeLocale,
							);
						} else {
							throw new Error(
								`entries 仅适用于经历列表板块，当前板块 ${args.section} 请使用 text`,
							);
						}

						const saved = await saveResumeDraft(ownerKey(auth), next);
						if (!saved) throw new Error("服务端草稿保存失败");
						return { saved: true, section: args.section, workspace: next };
					},
				),
		);
	}

	if (hasPermission(auth, "resume:export")) {
		server.registerTool(
			"export_resume",
			toolConfig(getInfo("export_resume"), {
				format: z
					.enum(["ats_text", "markdown", "json", "html"])
					.describe("导出格式"),
				locale: localeSchema,
				workspace: workspaceSchema.optional(),
			}),
			async (args) =>
				runTool("export_resume", args as Record<string, unknown>, async () => {
					const workspace = args.workspace
						? resolveWorkspaceArg(args.workspace)
						: (await loadWorkspace(auth)).workspace;
					if (!workspace) throw new Error("workspace 格式不合法");
					const locale = args.locale as ResumeLocale;
					const base =
						workspace.data.name.trim().replace(/\s+/g, "-") || "resume";
					switch (args.format) {
						case "ats_text":
							return {
								format: args.format,
								filename: `${base}-ats.txt`,
								content: buildAtsText(
									workspace.data,
									workspace.sectionOrder,
									workspace.skillsMode,
									locale,
								),
							};
						case "markdown":
							return {
								format: args.format,
								filename: `${base}.md`,
								content: serializeResumeMarkdown(workspace, locale),
							};
						case "json":
							return {
								format: args.format,
								filename: `${base}.json`,
								content: JSON.stringify(workspace, null, 2),
							};
						case "html":
							return {
								format: args.format,
								filename: `${base}.html`,
								content: renderResumeHtml(workspace, locale),
								note: "PDF 请使用网页端 /tools/resume 的 window.print()",
							};
					}
				}),
		);
	}

	return server;
}
