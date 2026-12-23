import type {
	McpPermission,
	McpRoleName,
} from "#/modules/mcp/contracts/permissions";

/** 令牌列表 / 创建接口的返回视图（前后端共用） */
export interface McpTokenView {
	id: string;
	name: string;
	tokenPrefix: string;
	scopes: McpPermission[];
	effectivePermissions: McpPermission[];
	expiresAt: string;
	revokedAt: string | null;
	lastUsedAt: string | null;
	createdAt: string;
	status: "active" | "expired" | "revoked";
}

export interface McpUserAdminView {
	id: string;
	githubLogin: string;
	name: string;
	email: string | null;
	role: McpRoleName;
	permissions: McpPermission[];
	active: boolean;
	createdAt: string;
	tokenCount: number;
	activeTokenCount: number;
}

export interface McpAuthContext {
	tokenId: string;
	tokenName: string;
	tokenPrefix: string;
	user: {
		id: string;
		siteUserId: string | null;
		githubId: string;
		githubLogin: string;
		name: string;
		email: string | null;
		role: McpRoleName;
	};
	permissions: McpPermission[];
}

export interface McpAccessOverview {
	signedIn: true;
	user: {
		githubLogin: string;
		name: string;
		role: McpRoleName;
		permissions: McpPermission[];
		active: boolean;
	};
	tokens: McpTokenView[];
	canManageUsers: boolean;
}

/** 文章页 MCP 提示词组件使用的轻量权限能力视图 */
export interface McpViewerCapabilities {
	signedIn: boolean;
	isOwner: boolean;
	role: McpRoleName | null;
	permissions: McpPermission[];
	active: boolean;
}

export interface McpAccessRequestView {
	id: string;
	requester: {
		login: string;
		name: string;
		avatarUrl: string | null;
		email: string | null;
	};
	requestedPermissions: McpPermission[];
	reason: string;
	status: "pending" | "approved" | "rejected" | "cancelled";
	reviewNote: string | null;
	createdAt: string;
	reviewedAt: string | null;
}
