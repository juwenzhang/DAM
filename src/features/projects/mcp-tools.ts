/**
 * 作品集 MCP Server 暴露的工具元数据（服务端注册与前端展示共用）。
 */

export interface McpToolParam {
	name: string;
	required?: boolean;
	placeholder?: string;
	defaultValue?: string;
}

export interface McpToolInfo {
	name: string;
	title: string;
	description: string;
	params: McpToolParam[];
}

export const MCP_TOOLS: McpToolInfo[] = [
	{
		name: "list_projects",
		title: "作品集仓库列表",
		description:
			"列出本站作品集中的全部 GitHub 仓库及动态元数据（简介、stars、topics/标签、技术栈、STAR、创建/活跃时间）。",
		params: [],
	},
	{
		name: "get_repo",
		title: "获取仓库详情",
		description: "按 owner/repo 获取单个仓库详情。",
		params: [
			{ name: "owner", required: true, placeholder: "juwenzhang" },
			{ name: "repo", required: true, placeholder: "searchlight" },
		],
	},
	{
		name: "list_commits",
		title: "提交记录列表",
		description: "分页获取仓库的提交记录（每页 20 条）。",
		params: [
			{ name: "owner", required: true, placeholder: "juwenzhang" },
			{ name: "repo", required: true, placeholder: "searchlight" },
			{ name: "page", placeholder: "1", defaultValue: "1" },
		],
	},
	{
		name: "get_commit",
		title: "提交变更详情",
		description: "获取某次提交的变更详情（文件列表 + diff patch）。",
		params: [
			{ name: "owner", required: true, placeholder: "juwenzhang" },
			{ name: "repo", required: true, placeholder: "searchlight" },
			{ name: "sha", required: true, placeholder: "提交 SHA" },
		],
	},
	{
		name: "get_activity",
		title: "仓库活跃度",
		description: "获取仓库全历史按月提交活跃数据。",
		params: [
			{ name: "owner", required: true, placeholder: "juwenzhang" },
			{ name: "repo", required: true, placeholder: "searchlight" },
		],
	},
	{
		name: "get_readme",
		title: "仓库 README",
		description:
			"获取仓库 README（渲染后的 HTML）；lang 可选 en（默认）或 zh（中文 README 变体）。",
		params: [
			{ name: "owner", required: true, placeholder: "juwenzhang" },
			{ name: "repo", required: true, placeholder: "searchlight" },
			{ name: "lang", placeholder: "en 或 zh", defaultValue: "en" },
		],
	},
	{
		name: "get_code",
		title: "浏览仓库代码",
		description: "浏览仓库目录或读取文件内容（path 为空表示根目录）。",
		params: [
			{ name: "owner", required: true, placeholder: "juwenzhang" },
			{ name: "repo", required: true, placeholder: "searchlight" },
			{ name: "path", placeholder: "Cargo.toml", defaultValue: "" },
		],
	},
	{
		name: "get_language_stats",
		title: "全仓库语言占比",
		description: "统计全部仓库各语言使用占比（按字节）。",
		params: [],
	},
];

export function getMcpToolInfo(name: string): McpToolInfo | undefined {
	return MCP_TOOLS.find((tool) => tool.name === name);
}
