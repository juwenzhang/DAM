export type SiteUserRole = "owner" | "user";

export interface SiteUserMcpSummary {
	id: string;
	role: "owner" | "standard";
	active: boolean;
	permissions: string[];
}

export interface SiteUserAdminView {
	id: string;
	githubId: string;
	githubLogin: string;
	name: string;
	email: string | null;
	avatarUrl: string | null;
	role: SiteUserRole;
	createdAt: string;
	updatedAt: string;
	authoredPostCount: number;
	collaboratorPostCount: number;
	mcpProfile: SiteUserMcpSummary | null;
}

export interface UpdateSiteUserRoleInput {
	id: string;
	role: SiteUserRole;
}
