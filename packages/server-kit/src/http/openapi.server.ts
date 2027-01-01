import { API_KEY_SCOPES } from "@dam/contracts/auth/api-key";

type JsonSchema = Record<string, unknown>;

function jsonResponse(description: string, schema: JsonSchema) {
	return {
		description,
		content: {
			"application/json": { schema },
		},
	};
}

function dataResponse(description: string, schema: JsonSchema) {
	return jsonResponse(description, {
		type: "object",
		required: ["data"],
		properties: { data: schema },
	});
}

const apiErrorResponse = (description: string) =>
	jsonResponse(description, { $ref: "#/components/schemas/ApiError" });

const commonErrorResponses = {
	"400": apiErrorResponse("Invalid request or validation error"),
	"401": apiErrorResponse("Authentication required or invalid API key"),
	"403": apiErrorResponse("Forbidden or API key lacks required scope"),
	"404": apiErrorResponse("Resource not found"),
	"429": apiErrorResponse("Rate limit exceeded (see Retry-After)"),
	"500": apiErrorResponse("Internal server error"),
};

const publicReadSecurity = [{ bearerAuth: [] }, { apiKeyHeader: [] }, {}];
const authSecurity = [{ bearerAuth: [] }, { apiKeyHeader: [] }];

const openApiDocument = {
	openapi: "3.1.0",
	info: {
		title: "DAM API",
		version: "1.0.0",
		description:
			"DAM 个人数字枢纽 REST API v1。支持浏览器 Cookie 登录态与 API Key（Authorization: Bearer dam_key_... 或 X-API-Key）。所有响应使用 { data } / { error } 信封，并带 X-API-Version: v1 响应头。接口按 API Key / 会话 / IP + User-Agent 分层限流，超限返回 429 与 Retry-After。",
	},
	servers: [{ url: "/", description: "Current site" }],
	tags: [
		{ name: "Auth", description: "Current identity" },
		{ name: "Posts", description: "Blog posts, drafts and publishing" },
		{ name: "Reviews", description: "Review workflow" },
		{ name: "Media", description: "Media upload" },
		{ name: "Projects", description: "Portfolio projects" },
		{
			name: "Experiences",
			description: "Work, internship and campus experiences",
		},
		{ name: "ShareLinks", description: "Post share link management" },
		{ name: "ApiKeys", description: "Self-service API key management" },
		{ name: "Site", description: "Site profile and about content" },
		{ name: "Notifications", description: "In-app notifications" },
		{
			name: "Announcements",
			description:
				"Editable announcement / release notifications (site owner only)",
		},
		{ name: "GitHub", description: "Portfolio GitHub data (read-only)" },
		{ name: "Users", description: "Site user management" },
	],
	components: {
		securitySchemes: {
			bearerAuth: {
				type: "http",
				scheme: "bearer",
				bearerFormat: "dam_key_<random>",
				description: "API Key created at /account/mcp/api-keys",
			},
			apiKeyHeader: {
				type: "apiKey",
				in: "header",
				name: "X-API-Key",
				description: "Alternative API Key header",
			},
		},
		schemas: {
			ApiError: {
				type: "object",
				required: ["error"],
				properties: {
					error: {
						type: "object",
						required: ["code", "message"],
						properties: {
							code: { type: "string" },
							message: { type: "string" },
							details: {},
						},
					},
				},
			},
			ApiKeyScope: {
				type: "string",
				enum: [...API_KEY_SCOPES],
			},
			PostStatus: {
				type: "string",
				enum: ["draft", "pending_review", "published"],
			},
			PostVisibility: {
				type: "string",
				enum: ["public", "private"],
			},
			TocItem: {
				type: "object",
				required: ["id", "text", "level"],
				properties: {
					id: { type: "string" },
					text: { type: "string" },
					level: { type: "integer", enum: [2, 3] },
				},
			},
			PostCollaborator: {
				type: "object",
				properties: {
					login: { type: "string" },
					name: { type: "string" },
					avatarUrl: { type: ["string", "null"] },
					role: { type: "string", enum: ["author", "collaborator"] },
				},
			},
			PostMeta: {
				type: "object",
				required: ["slug", "title", "description", "date", "tags"],
				properties: {
					slug: { type: "string" },
					title: { type: "string" },
					titleEn: { type: "string" },
					description: { type: "string" },
					descriptionEn: { type: "string" },
					date: { type: "string", format: "date" },
					tags: { type: "array", items: { type: "string" } },
					coverImage: { type: "string" },
					viewCount: { type: "integer" },
					visibility: { $ref: "#/components/schemas/PostVisibility" },
					updatedAt: { type: "string" },
					collaborators: {
						type: "array",
						items: { $ref: "#/components/schemas/PostCollaborator" },
					},
				},
			},
			PostDetail: {
				allOf: [
					{ $ref: "#/components/schemas/PostMeta" },
					{
						type: "object",
						properties: {
							html: { type: "string" },
							toc: {
								type: "array",
								items: { $ref: "#/components/schemas/TocItem" },
							},
							restricted: { type: "boolean" },
						},
					},
				],
			},
			PostEditorInput: {
				type: "object",
				properties: {
					slug: { type: "string" },
					title: { type: "string" },
					titleEn: { type: "string" },
					description: { type: "string" },
					descriptionEn: { type: "string" },
					date: { type: "string", format: "date" },
					tags: { type: "array", items: { type: "string" } },
					coverImage: { type: "string" },
					coverPrompt: { type: "string" },
					status: { $ref: "#/components/schemas/PostStatus" },
					visibility: { $ref: "#/components/schemas/PostVisibility" },
					content: { type: "string" },
					authorUserId: { type: ["string", "null"] },
					submittedByUserId: { type: ["string", "null"] },
					submittedAt: { type: ["string", "null"] },
					reviewNote: { type: ["string", "null"] },
				},
			},
			PostInput: {
				type: "object",
				required: ["slug", "title", "description", "date", "content"],
				properties: {
					slug: { type: "string", pattern: "^[a-z0-9]+(?:-[a-z0-9]+)*$" },
					title: { type: "string" },
					titleEn: { type: "string" },
					description: { type: "string" },
					descriptionEn: { type: "string" },
					date: { type: "string", format: "date" },
					tags: { type: "array", items: { type: "string" } },
					coverImage: { type: "string" },
					coverPrompt: { type: "string" },
					status: { $ref: "#/components/schemas/PostStatus" },
					visibility: { $ref: "#/components/schemas/PostVisibility" },
					content: { type: "string" },
				},
			},
			PostPatch: {
				type: "object",
				properties: {
					title: { type: "string" },
					titleEn: { type: "string" },
					description: { type: "string" },
					descriptionEn: { type: "string" },
					date: { type: "string", format: "date" },
					tags: { type: "array", items: { type: "string" } },
					coverImage: { type: "string" },
					coverPrompt: { type: "string" },
					status: { $ref: "#/components/schemas/PostStatus" },
					visibility: { $ref: "#/components/schemas/PostVisibility" },
					content: { type: "string" },
				},
			},
			PublishResult: {
				type: "object",
				properties: {
					slug: { type: "string" },
					status: { $ref: "#/components/schemas/PostStatus" },
					visibility: { $ref: "#/components/schemas/PostVisibility" },
					version: { type: "string" },
					markdownPath: { type: ["string", "null"] },
					coverImagePath: { type: ["string", "null"] },
					coverImageUrl: { type: "string" },
					coverSource: { type: "string" },
					url: { type: "string" },
				},
			},
			ReviewInput: {
				type: "object",
				required: ["slug", "action"],
				properties: {
					slug: { type: "string" },
					action: {
						type: "string",
						enum: ["submit", "approve", "reject"],
						description:
							"submit 需要 posts:write；approve / reject 需要 posts:review",
					},
					note: { type: "string", maxLength: 1000 },
				},
			},
			ProjectInput: {
				type: "object",
				required: ["owner", "repo"],
				properties: {
					owner: { type: "string" },
					repo: { type: "string" },
					title: { type: "string" },
					description: { type: "string" },
					descriptionEn: { type: "string" },
					coverImage: { type: "string" },
					status: {
						type: "string",
						enum: ["building", "maintaining", "archived"],
					},
					techStack: { type: "array", items: { type: "string" } },
					techStackEn: { type: "array", items: { type: "string" } },
					star: { type: "object" },
					featured: { type: "boolean" },
					visible: { type: "boolean" },
				},
			},
			ProjectAdminView: {
				type: "object",
				properties: {
					id: { type: "string" },
					owner: { type: "string" },
					repo: { type: "string" },
					title: { type: "string" },
					description: { type: "string" },
					descriptionEn: { type: "string" },
					coverImage: { type: "string" },
					status: { type: "string" },
					techStack: { type: "array", items: { type: "string" } },
					techStackEn: { type: "array", items: { type: "string" } },
					star: { type: "object" },
					featured: { type: "boolean" },
					visible: { type: "boolean" },
					sortOrder: { type: "integer" },
					createdAt: { type: "string" },
					updatedAt: { type: "string" },
				},
			},
			NotificationView: {
				type: "object",
				properties: {
					id: { type: "string" },
					type: { type: "string" },
					title: { type: "string" },
					body: { type: "string" },
					link: { type: ["string", "null"] },
					readAt: { type: ["string", "null"] },
					createdAt: { type: "string" },
				},
			},
			AnnouncementView: {
				type: "object",
				properties: {
					id: { type: "string" },
					title: { type: "string" },
					summary: { type: "string" },
					bodyMarkdown: { type: "string" },
					link: { type: ["string", "null"] },
					kind: {
						type: "string",
						enum: ["release", "announcement", "maintenance"],
					},
					status: {
						type: "string",
						enum: [
							"draft",
							"scheduled",
							"sending",
							"sent",
							"failed",
							"cancelled",
						],
					},
					channels: {
						type: "array",
						items: { type: "string", enum: ["in_app", "email"] },
					},
					audience: { type: "object" },
					source: {
						type: "string",
						enum: ["manual", "api", "mcp", "github"],
					},
					sourceRef: { type: ["string", "null"] },
					aiSummary: { type: ["string", "null"] },
					dedupeKey: { type: ["string", "null"] },
					scheduledAt: { type: ["string", "null"] },
					sentAt: { type: ["string", "null"] },
					createdAt: { type: "string" },
					updatedAt: { type: "string" },
					createdByLogin: { type: ["string", "null"] },
					updatedByLogin: { type: ["string", "null"] },
					recipientCount: { type: "integer" },
					sentCount: { type: "integer" },
					failedCount: { type: "integer" },
					skippedCount: { type: "integer" },
				},
			},
			AnnouncementRecipientView: {
				type: "object",
				properties: {
					id: { type: "string" },
					announcementId: { type: "string" },
					userId: { type: ["string", "null"] },
					login: { type: ["string", "null"] },
					email: { type: ["string", "null"] },
					status: {
						type: "string",
						enum: ["pending", "sent", "skipped", "failed"],
					},
					channelsSent: {
						type: "array",
						items: { type: "string", enum: ["in_app", "email"] },
					},
					notificationId: { type: ["string", "null"] },
					error: { type: ["string", "null"] },
					sentAt: { type: ["string", "null"] },
					createdAt: { type: "string" },
				},
			},
			SiteUserAdminView: {
				type: "object",
				properties: {
					id: { type: "string" },
					githubId: { type: "string" },
					githubLogin: { type: "string" },
					name: { type: "string" },
					email: { type: ["string", "null"] },
					avatarUrl: { type: ["string", "null"] },
					role: { type: "string", enum: ["owner", "user"] },
					createdAt: { type: "string" },
					updatedAt: { type: "string" },
					authoredPostCount: { type: "integer" },
					collaboratorPostCount: { type: "integer" },
					mcpProfile: { type: ["object", "null"] },
				},
			},
		},
	},
	paths: {
		"/api/v1/me": {
			get: {
				tags: ["Auth"],
				summary: "Get current authenticated actor",
				security: authSecurity,
				responses: {
					"200": dataResponse("Current actor", { type: "object" }),
					"401": apiErrorResponse("Authentication required"),
				},
			},
		},
		"/api/v1/posts": {
			get: {
				tags: ["Posts"],
				summary: "List or search posts",
				description:
					"默认搜索公开文章。传入 mine=true 时列出当前用户自己的文章（含草稿 / 私有）；API Key 需要 posts:read_own。",
				security: publicReadSecurity,
				parameters: [
					{
						name: "q",
						in: "query",
						schema: { type: "string" },
						description: "Keyword search",
					},
					{
						name: "tag",
						in: "query",
						schema: { type: "string" },
					},
					{
						name: "collaborator",
						in: "query",
						schema: { type: "string" },
					},
					{
						name: "limit",
						in: "query",
						schema: { type: "integer", minimum: 1, maximum: 100 },
					},
					{
						name: "offset",
						in: "query",
						schema: { type: "integer", minimum: 0, maximum: 10000 },
					},
					{
						name: "mine",
						in: "query",
						schema: { type: "boolean" },
						description:
							"List posts authored by or shared with the current user",
					},
				],
				responses: {
					"200": dataResponse("Post list", { type: "object" }),
					...commonErrorResponses,
				},
			},
			post: {
				tags: ["Posts"],
				summary: "Create or overwrite a post",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/PostInput" },
						},
					},
				},
				responses: {
					"200": dataResponse("Publish result", {
						$ref: "#/components/schemas/PublishResult",
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/posts/{slug}": {
			get: {
				tags: ["Posts"],
				summary: "Get post detail or editable source",
				description:
					"默认返回公开 / 私有文章详情（匿名请求仅返回预览）。传入 source=true 返回可编辑 Markdown 原文，仅作者 / 站长 / posts:read_draft 可读；API Key 还需要 posts:read_own 或 posts:read_draft。",
				security: publicReadSecurity,
				parameters: [
					{
						name: "slug",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "source",
						in: "query",
						schema: { type: "boolean" },
						description:
							"Return editable Markdown source for drafts/private posts",
					},
				],
				responses: {
					"200": dataResponse("Post detail or editable source", {
						oneOf: [
							{ $ref: "#/components/schemas/PostDetail" },
							{ $ref: "#/components/schemas/PostEditorInput" },
						],
					}),
					...commonErrorResponses,
				},
			},
			patch: {
				tags: ["Posts"],
				summary: "Partially update a post",
				description:
					"未传字段保留原值。目标状态为 published 时 API Key 需要 posts:publish。",
				security: authSecurity,
				parameters: [
					{
						name: "slug",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/PostPatch" },
						},
					},
				},
				responses: {
					"200": dataResponse("Publish result", {
						$ref: "#/components/schemas/PublishResult",
					}),
					...commonErrorResponses,
				},
			},
			delete: {
				tags: ["Posts"],
				summary: "Delete a post",
				security: authSecurity,
				parameters: [
					{
						name: "slug",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Deletion result", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/reviews": {
			get: {
				tags: ["Reviews"],
				summary: "List pending reviews",
				security: authSecurity,
				responses: {
					"200": dataResponse("Pending review list", { type: "object" }),
					...commonErrorResponses,
				},
			},
			post: {
				tags: ["Reviews"],
				summary: "Submit or review a post",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ReviewInput" },
						},
					},
				},
				responses: {
					"200": dataResponse("Review result", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/media": {
			post: {
				tags: ["Media"],
				summary: "Upload media to ImageKit",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"multipart/form-data": {
							schema: {
								type: "object",
								required: ["file", "folder"],
								properties: {
									file: { type: "string", format: "binary" },
									folder: { type: "string", description: "dam-* folder path" },
									fileName: { type: "string" },
									tags: { type: "string", description: "Comma separated tags" },
									ownerType: {
										type: "string",
										enum: ["post", "site", "project", "experience"],
									},
									ownerId: { type: "string" },
									kind: { type: "string" },
									description: { type: "string" },
								},
							},
						},
					},
				},
				responses: {
					"201": dataResponse("Upload result", { type: "object" }),
					"413": apiErrorResponse("File too large"),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/projects": {
			get: {
				tags: ["Projects"],
				summary: "List public projects",
				security: publicReadSecurity,
				responses: {
					"200": dataResponse("Public project list", { type: "object" }),
					...commonErrorResponses,
				},
			},
			post: {
				tags: ["Projects"],
				summary: "Create a project (owner only)",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ProjectInput" },
						},
					},
				},
				responses: {
					"201": dataResponse("Created project", {
						$ref: "#/components/schemas/ProjectAdminView",
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/projects/{id}": {
			get: {
				tags: ["Projects"],
				summary: "Get a public project by id",
				security: publicReadSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Public project", { type: "object" }),
					...commonErrorResponses,
				},
			},
			put: {
				tags: ["Projects"],
				summary: "Update a project (owner only)",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { $ref: "#/components/schemas/ProjectInput" },
						},
					},
				},
				responses: {
					"200": dataResponse("Updated project", {
						$ref: "#/components/schemas/ProjectAdminView",
					}),
					...commonErrorResponses,
				},
			},
			delete: {
				tags: ["Projects"],
				summary: "Delete a project (owner only)",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Deleted", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/site": {
			get: {
				tags: ["Site"],
				summary: "Get site profile and about content",
				security: publicReadSecurity,
				responses: {
					"200": dataResponse("Site content", { type: "object" }),
					...commonErrorResponses,
				},
			},
			patch: {
				tags: ["Site"],
				summary: "Update site profile / about content (owner only)",
				description:
					"body 可包含 profile 或 about 任一 / 两者。需要 site:write scope。",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: {
								type: "object",
								properties: {
									profile: { type: "object" },
									about: { type: "object" },
								},
							},
						},
					},
				},
				responses: {
					"200": dataResponse("Updated site content", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/site/reset": {
			post: {
				tags: ["Site"],
				summary:
					"Reset site profile or about content to defaults (primary owner only)",
				description:
					'需要 site:write scope；body 为 { target: "profile" | "about" }。',
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: {
								type: "object",
								required: ["target"],
								properties: {
									target: { type: "string", enum: ["profile", "about"] },
								},
							},
						},
					},
				},
				responses: {
					"200": dataResponse("Reset site content", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/experiences": {
			get: {
				tags: ["Experiences"],
				summary: "List experiences",
				description:
					"默认返回公开经历；?admin=true 返回后台完整视图（仅站点主所有者）。",
				security: publicReadSecurity,
				parameters: [
					{
						name: "admin",
						in: "query",
						required: false,
						schema: { type: "string", enum: ["true", "1"] },
					},
				],
				responses: {
					"200": dataResponse("Experience list", { type: "object" }),
					...commonErrorResponses,
				},
			},
			post: {
				tags: ["Experiences"],
				summary: "Create an experience (primary owner only)",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { type: "object" },
						},
					},
				},
				responses: {
					"201": dataResponse("Created experience", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/experiences/{id}": {
			put: {
				tags: ["Experiences"],
				summary: "Update an experience (primary owner only)",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { type: "object" },
						},
					},
				},
				responses: {
					"200": dataResponse("Updated experience", { type: "object" }),
					...commonErrorResponses,
				},
			},
			delete: {
				tags: ["Experiences"],
				summary: "Delete an experience (primary owner only)",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Deleted", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/experiences/reorder": {
			post: {
				tags: ["Experiences"],
				summary: "Reorder experiences (primary owner only)",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: {
								type: "object",
								required: ["ids"],
								properties: {
									ids: { type: "array", items: { type: "string" } },
								},
							},
						},
					},
				},
				responses: {
					"200": dataResponse("Reorder result", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/share-links": {
			get: {
				tags: ["ShareLinks"],
				summary: "List post share links (owner only)",
				security: authSecurity,
				responses: {
					"200": dataResponse("Share link list", { type: "object" }),
					...commonErrorResponses,
				},
			},
			post: {
				tags: ["ShareLinks"],
				summary: "Create a share link for a published public post",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: {
								type: "object",
								required: ["slug"],
								properties: {
									slug: { type: "string" },
									maxUses: { type: "integer", minimum: 1, maximum: 100 },
									expiresInDays: { type: "integer", minimum: 1, maximum: 30 },
								},
							},
						},
					},
				},
				responses: {
					"201": dataResponse("Created share link", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/share-links/{id}": {
			patch: {
				tags: ["ShareLinks"],
				summary: "Renew or revoke a share link (owner only)",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: {
								type: "object",
								required: ["action"],
								properties: {
									action: { type: "string", enum: ["renew", "revoke"] },
									expiresInDays: {
										type: "integer",
										minimum: 1,
										maximum: 365,
									},
									resetUsedCount: { type: "boolean" },
								},
							},
						},
					},
				},
				responses: {
					"200": dataResponse("Updated share link", { type: "object" }),
					...commonErrorResponses,
				},
			},
			delete: {
				tags: ["ShareLinks"],
				summary: "Delete a share link (owner only)",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Deleted", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/api-keys": {
			get: {
				tags: ["ApiKeys"],
				summary: "List current user's API keys and allowed scopes",
				security: authSecurity,
				responses: {
					"200": dataResponse("API key overview", { type: "object" }),
					...commonErrorResponses,
				},
			},
			post: {
				tags: ["ApiKeys"],
				summary: "Create an API key",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: {
								type: "object",
								required: ["name", "scopes", "expiresInDays"],
								properties: {
									name: { type: "string", maxLength: 64 },
									scopes: {
										type: "array",
										minItems: 1,
										items: { $ref: "#/components/schemas/ApiKeyScope" },
									},
									expiresInDays: {
										type: "integer",
										minimum: 1,
										maximum: 366,
									},
								},
							},
						},
					},
				},
				responses: {
					"201": dataResponse("Created API key (token shown once)", {
						type: "object",
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/api-keys/{id}": {
			patch: {
				tags: ["ApiKeys"],
				summary: "Update an API key's name or scopes (active keys only)",
				description:
					"Requires scope api-keys:write. Only the key owner can update it; new scopes cannot exceed the caller's grantable scopes (API keys cannot escalate their own permissions).",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: {
								type: "object",
								properties: {
									name: { type: "string", maxLength: 64 },
									scopes: {
										type: "array",
										minItems: 1,
										items: { $ref: "#/components/schemas/ApiKeyScope" },
									},
								},
							},
						},
					},
				},
				responses: {
					"200": dataResponse("Updated API key", { type: "object" }),
					...commonErrorResponses,
				},
			},
			delete: {
				tags: ["ApiKeys"],
				summary: "Revoke an API key",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Revoked", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/notifications": {
			get: {
				tags: ["Notifications"],
				summary: "List current user's notifications",
				security: authSecurity,
				parameters: [
					{
						name: "limit",
						in: "query",
						schema: { type: "integer", minimum: 1, maximum: 50 },
					},
				],
				responses: {
					"200": dataResponse("Notification list and unread count", {
						type: "object",
						properties: {
							items: {
								type: "array",
								items: {
									$ref: "#/components/schemas/NotificationView",
								},
							},
							unread: { type: "integer" },
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/notifications/{id}": {
			patch: {
				tags: ["Notifications"],
				summary: "Mark a notification as read",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Marked read", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/notifications/read-all": {
			post: {
				tags: ["Notifications"],
				summary: "Mark all notifications as read",
				security: authSecurity,
				responses: {
					"200": dataResponse("Updated count", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/announcements": {
			get: {
				tags: ["Announcements"],
				summary: "List announcements (owner only)",
				description: "Requires API key scope: announcements:read",
				security: authSecurity,
				parameters: [
					{
						name: "status",
						in: "query",
						schema: {
							type: "string",
							enum: [
								"draft",
								"scheduled",
								"sending",
								"sent",
								"failed",
								"cancelled",
							],
						},
					},
					{
						name: "limit",
						in: "query",
						schema: { type: "integer", minimum: 1, maximum: 100 },
					},
				],
				responses: {
					"200": dataResponse("Announcement list", {
						type: "object",
						properties: {
							items: {
								type: "array",
								items: { $ref: "#/components/schemas/AnnouncementView" },
							},
							total: { type: "integer" },
						},
					}),
					...commonErrorResponses,
				},
			},
			post: {
				tags: ["Announcements"],
				summary: "Create an announcement draft or publish it (owner only)",
				description:
					"Requires API key scope: announcements:write. With mode=publish also requires announcements:send. A duplicate dedupeKey returns the existing record with deduped=true.",
				security: authSecurity,
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: {
								type: "object",
								required: ["title", "bodyMarkdown"],
								properties: {
									title: { type: "string", maxLength: 160 },
									summary: { type: "string", maxLength: 400 },
									bodyMarkdown: { type: "string", maxLength: 20000 },
									link: { type: ["string", "null"] },
									kind: {
										type: "string",
										enum: ["release", "announcement", "maintenance"],
									},
									channels: {
										type: "array",
										items: { type: "string", enum: ["in_app", "email"] },
									},
									audience: {
										type: "object",
										description:
											'{ "type": "all" | "owners" } or { "type": "logins", "logins": [...] } or { "type": "emails", "emails": [...] }',
									},
									scheduledAt: { type: ["string", "null"] },
									aiSummary: { type: ["string", "null"] },
									source: {
										type: "string",
										enum: ["manual", "api", "mcp", "github"],
									},
									sourceRef: { type: ["string", "null"] },
									dedupeKey: { type: ["string", "null"] },
									mode: { type: "string", enum: ["draft", "publish"] },
								},
							},
						},
					},
				},
				responses: {
					"200": dataResponse("Existing announcement (deduped)", {
						type: "object",
						properties: {
							announcement: {
								$ref: "#/components/schemas/AnnouncementView",
							},
							deduped: { type: "boolean" },
						},
					}),
					"201": dataResponse("Created announcement", {
						type: "object",
						properties: {
							announcement: {
								$ref: "#/components/schemas/AnnouncementView",
							},
							deduped: { type: "boolean" },
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/announcements/{id}": {
			get: {
				tags: ["Announcements"],
				summary: "Get an announcement (owner only)",
				description: "Requires API key scope: announcements:read",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Announcement detail", {
						type: "object",
						properties: {
							announcement: {
								$ref: "#/components/schemas/AnnouncementView",
							},
						},
					}),
					...commonErrorResponses,
				},
			},
			patch: {
				tags: ["Announcements"],
				summary: "Update an editable announcement (owner only)",
				description: "Requires API key scope: announcements:write",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: { type: "object" },
						},
					},
				},
				responses: {
					"200": dataResponse("Updated announcement", {
						type: "object",
						properties: {
							announcement: {
								$ref: "#/components/schemas/AnnouncementView",
							},
						},
					}),
					...commonErrorResponses,
				},
			},
			delete: {
				tags: ["Announcements"],
				summary: "Delete an announcement (owner only)",
				description: "Requires API key scope: announcements:write",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Deleted", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/announcements/{id}/send": {
			post: {
				tags: ["Announcements"],
				summary: "Send or schedule an announcement (owner only)",
				description:
					"Requires API key scope: announcements:send. Omit scheduledAt to send immediately; a future scheduledAt schedules delivery.",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				requestBody: {
					required: false,
					content: {
						"application/json": {
							schema: {
								type: "object",
								properties: {
									scheduledAt: { type: ["string", "null"] },
								},
							},
						},
					},
				},
				responses: {
					"200": dataResponse("Sent or scheduled announcement", {
						type: "object",
						properties: {
							announcement: {
								$ref: "#/components/schemas/AnnouncementView",
							},
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/announcements/{id}/send-test": {
			post: {
				tags: ["Announcements"],
				summary: "Send a test email for an announcement (owner only)",
				description: "Requires API key scope: announcements:send",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				requestBody: {
					required: false,
					content: {
						"application/json": {
							schema: {
								type: "object",
								properties: { email: { type: "string" } },
							},
						},
					},
				},
				responses: {
					"200": dataResponse("Test send result", {
						type: "object",
						properties: {
							status: { type: "string", enum: ["sent", "skipped", "failed"] },
							to: { type: ["string", "null"] },
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/announcements/{id}/cancel": {
			post: {
				tags: ["Announcements"],
				summary: "Cancel a scheduled announcement (owner only)",
				description: "Requires API key scope: announcements:write",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Cancelled announcement", {
						type: "object",
						properties: {
							announcement: {
								$ref: "#/components/schemas/AnnouncementView",
							},
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/announcements/{id}/recipients": {
			get: {
				tags: ["Announcements"],
				summary: "List announcement recipients (owner only)",
				description: "Requires API key scope: announcements:read",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "limit",
						in: "query",
						schema: { type: "integer", minimum: 1, maximum: 500 },
					},
				],
				responses: {
					"200": dataResponse("Recipient list", {
						type: "object",
						properties: {
							items: {
								type: "array",
								items: {
									$ref: "#/components/schemas/AnnouncementRecipientView",
								},
							},
							total: { type: "integer" },
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/users": {
			get: {
				tags: ["Users"],
				summary: "List site users (owner only)",
				security: authSecurity,
				responses: {
					"200": dataResponse("User list", {
						type: "object",
						properties: {
							items: {
								type: "array",
								items: { $ref: "#/components/schemas/SiteUserAdminView" },
							},
							total: { type: "integer" },
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/users/{id}": {
			patch: {
				tags: ["Users"],
				summary: "Update site user role (owner only)",
				security: authSecurity,
				parameters: [
					{
						name: "id",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				requestBody: {
					required: true,
					content: {
						"application/json": {
							schema: {
								type: "object",
								required: ["role"],
								properties: {
									role: { type: "string", enum: ["owner", "user"] },
								},
							},
						},
					},
				},
				responses: {
					"200": dataResponse("Updated user", {
						$ref: "#/components/schemas/SiteUserAdminView",
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/github/projects": {
			get: {
				tags: ["GitHub"],
				summary: "List portfolio GitHub repositories",
				security: publicReadSecurity,
				responses: {
					"200": dataResponse("Repository list", {
						type: "object",
						properties: {
							items: { type: "array", items: { type: "object" } },
							total: { type: "integer" },
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/github/repos/{owner}/{repo}": {
			get: {
				tags: ["GitHub"],
				summary: "Get a portfolio repository",
				security: publicReadSecurity,
				parameters: [
					{
						name: "owner",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "repo",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Repository detail", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/github/repos/{owner}/{repo}/commits": {
			get: {
				tags: ["GitHub"],
				summary: "List repository commits",
				security: publicReadSecurity,
				parameters: [
					{
						name: "owner",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "repo",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "page",
						in: "query",
						schema: { type: "integer", minimum: 1, maximum: 50 },
					},
				],
				responses: {
					"200": dataResponse("Commit list", {
						type: "object",
						properties: {
							items: { type: "array", items: { type: "object" } },
							page: { type: "integer" },
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/github/repos/{owner}/{repo}/commits/{sha}": {
			get: {
				tags: ["GitHub"],
				summary: "Get commit detail",
				security: publicReadSecurity,
				parameters: [
					{
						name: "owner",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "repo",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "sha",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Commit detail", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/github/repos/{owner}/{repo}/activity": {
			get: {
				tags: ["GitHub"],
				summary: "Get repository activity",
				security: publicReadSecurity,
				parameters: [
					{
						name: "owner",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "repo",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Activity points", {
						type: "object",
						properties: {
							items: { type: "array", items: { type: "object" } },
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/github/repos/{owner}/{repo}/readme": {
			get: {
				tags: ["GitHub"],
				summary: "Get rendered repository README",
				security: publicReadSecurity,
				parameters: [
					{
						name: "owner",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "repo",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "lang",
						in: "query",
						schema: { type: "string", enum: ["en", "zh"] },
					},
				],
				responses: {
					"200": dataResponse("Rendered README", {
						type: "object",
						properties: {
							filename: { type: "string" },
							html: { type: "string" },
						},
					}),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/github/repos/{owner}/{repo}/code": {
			get: {
				tags: ["GitHub"],
				summary: "Browse repository directory or file",
				security: publicReadSecurity,
				parameters: [
					{
						name: "owner",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "repo",
						in: "path",
						required: true,
						schema: { type: "string" },
					},
					{
						name: "path",
						in: "query",
						schema: { type: "string" },
					},
				],
				responses: {
					"200": dataResponse("Directory or file view", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
		"/api/v1/github/language-stats": {
			get: {
				tags: ["GitHub"],
				summary: "Get portfolio language statistics",
				security: publicReadSecurity,
				responses: {
					"200": dataResponse("Language statistics", { type: "object" }),
					...commonErrorResponses,
				},
			},
		},
	},
} as const;

export function getOpenApiDocument() {
	return openApiDocument;
}
