import type { McpPermission, McpRoleName } from "./permissions";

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
