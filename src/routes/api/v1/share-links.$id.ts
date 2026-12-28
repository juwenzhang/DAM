import { isSignedInActor } from "@dam/contracts/auth/actor";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import {
	deleteShareTokenById,
	renewShareTokenById,
	revokeShareTokenById,
} from "#/modules/blog/application/share.service.server";

const patchShareLinkSchema = z.object({
	action: z.enum(["renew", "revoke"]),
	expiresInDays: z.number().int().min(1).max(365).optional(),
	resetUsedCount: z.boolean().optional(),
});

export const Route = createFileRoute("/api/v1/share-links/$id")({
	server: {
		handlers: {
			PATCH: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "share:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) {
					return apiError(400, "invalid_id", "share link id is invalid");
				}

				let body: unknown;
				try {
					body = await request.json();
				} catch {
					return apiError(
						400,
						"invalid_json",
						"Request body must be valid JSON",
					);
				}
				const parsed = patchShareLinkSchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}

				try {
					if (parsed.data.action === "revoke") {
						const revoked = await revokeShareTokenById(id, actor);
						if (!revoked) {
							return apiError(
								404,
								"share_link_not_found",
								"share link not found or already revoked",
							);
						}
						return apiJson({ action: "revoke", id, revoked: true });
					}
					const link = await renewShareTokenById(id, actor, {
						expiresInDays: parsed.data.expiresInDays,
						resetUsedCount: parsed.data.resetUsedCount,
					});
					if (!link) {
						return apiError(
							404,
							"share_link_not_found",
							"share link not found",
						);
					}
					return apiJson({ action: "renew", link });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},

			DELETE: async ({ request, params }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "share:write");
				if (scopeError) return scopeError;
				const id = params.id?.trim() ?? "";
				if (!id) {
					return apiError(400, "invalid_id", "share link id is invalid");
				}
				try {
					const deleted = await deleteShareTokenById(id, actor);
					if (!deleted) {
						return apiError(
							404,
							"share_link_not_found",
							"share link not found",
						);
					}
					return apiJson({ id, deleted: true });
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
