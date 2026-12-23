export const API_KEY_SCOPES = [
	"posts:read",
	"posts:write",
	"posts:publish",
	"posts:delete",
	"posts:read_draft",
	"projects:read",
	"site:read",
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
	"posts:read_draft": {
		label: "读取草稿 / 待审核",
		description: "查看未发布文章与审核队列",
	},
	"projects:read": {
		label: "读取作品集",
		description: "读取公开作品集数据",
	},
	"site:read": {
		label: "读取站点信息",
		description: "读取个人资料与关于页内容",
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

export function normalizeApiKeyScopes(value: unknown): ApiKeyScope[] {
	if (!Array.isArray(value)) return [];
	const seen = new Set<ApiKeyScope>();
	for (const item of value) {
		if (
			typeof item === "string" &&
			(API_KEY_SCOPES as readonly string[]).includes(item)
		) {
			seen.add(item as ApiKeyScope);
		}
	}
	return Array.from(seen);
}
