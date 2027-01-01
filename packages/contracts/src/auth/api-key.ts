export const API_KEY_SCOPES = [
	"posts:read",
	"posts:read_own",
	"posts:write",
	"posts:publish",
	"posts:delete",
	"posts:read_draft",
	"posts:review",
	"media:write",
	"projects:read",
	"projects:write",
	"site:read",
	"site:write",
	"experiences:read",
	"experiences:write",
	"share:read",
	"share:write",
	"notifications:read",
	"notifications:write",
	"announcements:read",
	"announcements:write",
	"announcements:send",
	"api-keys:read",
	"api-keys:write",
	"github:read",
	"users:read",
	"users:write",
] as const;

export type ApiKeyScope = (typeof API_KEY_SCOPES)[number];

export interface ApiKeyScopeMeta {
	label: string;
	description: string;
}

export const API_KEY_SCOPE_META: Record<ApiKeyScope, ApiKeyScopeMeta> = {
	"posts:read": {
		label: "读取文章正文",
		description: "通过 API Key 读取完整正文（匿名请求仍只返回预览）",
	},
	"posts:write": {
		label: "创建 / 编辑文章",
		description: "创建或更新自己的文章（草稿、私有文章等）",
	},
	"posts:publish": {
		label: "发布文章",
		description: "直接发布文章；无此权限时只能保存草稿或提交审核",
	},
	"posts:delete": {
		label: "删除文章",
		description: "删除文章及其托管资源",
	},
	"posts:read_own": {
		label: "读取自己的草稿 / 私有文章",
		description: "查看自己作为作者或协作者的文章（含草稿、待审核、私有）",
	},
	"posts:read_draft": {
		label: "读取草稿 / 待审核",
		description: "查看未发布文章与审核队列",
	},
	"posts:review": {
		label: "审核文章",
		description: "查看待审核列表并通过或驳回作者提交的文章",
	},
	"media:write": {
		label: "上传媒体",
		description: "向 ImageKit 的 dam-* 目录上传图片或文件",
	},
	"projects:read": {
		label: "读取作品集",
		description: "读取公开作品集数据",
	},
	"projects:write": {
		label: "管理作品集",
		description: "创建、更新、删除作品集项目（仅站长）",
	},
	"site:read": {
		label: "读取站点信息",
		description: "读取个人资料与关于页内容",
	},
	"site:write": {
		label: "更新站点信息",
		description: "更新个人资料与关于页内容（仅站长）",
	},
	"experiences:read": {
		label: "读取经历",
		description: "读取工作、实习与校园经历数据",
	},
	"experiences:write": {
		label: "管理经历",
		description: "创建、更新、删除与排序经历（仅站点主所有者）",
	},
	"share:read": {
		label: "读取分享链接",
		description: "查看文章分享令牌列表（仅站长）",
	},
	"share:write": {
		label: "管理分享链接",
		description: "创建、续期、撤销或删除文章分享链接",
	},
	"notifications:read": {
		label: "读取站内通知",
		description: "读取当前账号的通知列表与未读数",
	},
	"notifications:write": {
		label: "标记通知已读",
		description: "将当前账号的通知标记为已读",
	},
	"announcements:read": {
		label: "读取通知消息",
		description: "查看公告草稿、发送状态与收件人记录（仅站长）",
	},
	"announcements:write": {
		label: "管理通知消息",
		description: "创建、编辑、取消或删除公告与上线通知草稿（仅站长）",
	},
	"announcements:send": {
		label: "发送通知消息",
		description: "向注册用户批量发送站内通知与邮件公告（仅站长）",
	},
	"api-keys:read": {
		label: "读取 API Key",
		description: "查看当前账号的 API Key 列表与可授予权限",
	},
	"api-keys:write": {
		label: "管理 API Key",
		description: "创建、修改名称与权限、撤销当前账号的 API Key",
	},
	"github:read": {
		label: "读取 GitHub 数据",
		description:
			"读取作品集关联仓库的 GitHub 概览、提交、README 与代码（只读）",
	},
	"users:read": {
		label: "读取站点用户",
		description: "查看站点用户列表与 MCP 档案摘要（仅站长）",
	},
	"users:write": {
		label: "管理站点用户",
		description: "修改站点用户角色（仅站长）",
	},
};

export interface ApiKeyView {
	id: string;
	name: string;
	keyPrefix: string;
	scopes: ApiKeyScope[];
	expiresAt: string | null;
	lastUsedAt: string | null;
	revokedAt: string | null;
	createdAt: string;
	status: "active" | "expired" | "revoked";
}

export interface CreateApiKeyInput {
	name: string;
	scopes: string[];
	expiresInDays: number;
}

export interface UpdateApiKeyInput {
	name?: string;
	scopes?: string[];
}

export interface CreateApiKeyResult {
	apiKey: ApiKeyView;
	/** 明文 Token 只在创建时返回一次 */
	token: string;
}

export interface ApiKeyOverview {
	signedIn: boolean;
	keys: ApiKeyView[];
	allowedScopes: ApiKeyScope[];
}

export function isApiKeyScope(value: unknown): value is ApiKeyScope {
	return (
		typeof value === "string" &&
		(API_KEY_SCOPES as readonly string[]).includes(value)
	);
}

export function normalizeApiKeyScopes(value: unknown): ApiKeyScope[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<ApiKeyScope>();
	for (const item of value) {
		if (isApiKeyScope(item)) {
			seen.add(item);
		}
	}
	return Array.from(seen);
}
