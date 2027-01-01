import { updateAnnouncementSchema } from "@dam/contracts/notifications/announcement";
import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	deleteAnnouncement,
	getAnnouncementForActor,
	updateAnnouncement,
} from "#/modules/notifications/application/announcement.service.server";
import {
	announcementApiError,
	readAnnouncementJsonBody,
	resolveAnnouncementApiActor,
} from "#/modules/notifications/application/announcement-api.server";

export const Route = createFileRoute("/api/v1/announcements/$id")({
	server: {
		handlers: {
			GET: async ({ request, params }) => {
				const auth = await resolveAnnouncementApiActor(
					request,
					"announcements:read",
				);
				if (!auth.ok) return auth.response;
				const id = params.id?.trim() ?? "";
				if (!id) {
					return apiError(400, "invalid_id", "announcement id is invalid");
				}
				try {
					const announcement = await getAnnouncementForActor(auth.actor, id);
					if (!announcement) {
						return apiError(
							404,
							"announcement_not_found",
							"announcement not found",
						);
					}
					return apiJson(
						{ announcement },
						{ cacheControl: "private, no-store" },
					);
				} catch (error) {
					return announcementApiError(error);
				}
			},

			PATCH: async ({ request, params }) => {
				const auth = await resolveAnnouncementApiActor(
					request,
					"announcements:write",
				);
				if (!auth.ok) return auth.response;
				const id = params.id?.trim() ?? "";
				if (!id) {
					return apiError(400, "invalid_id", "announcement id is invalid");
				}
				const parsedBody = await readAnnouncementJsonBody(request);
				if (!parsedBody.ok) return parsedBody.response;
				const parsed = updateAnnouncementSchema.safeParse(parsedBody.body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}
				if (Object.keys(parsed.data).length === 0) {
					return apiError(
						400,
						"invalid_body",
						"At least one updatable field is required",
					);
				}
				try {
					const announcement = await updateAnnouncement(
						auth.actor,
						id,
						parsed.data,
					);
					return apiJson(
						{ announcement },
						{ cacheControl: "private, no-store" },
					);
				} catch (error) {
					return announcementApiError(error);
				}
			},

			DELETE: async ({ request, params }) => {
				const auth = await resolveAnnouncementApiActor(
					request,
					"announcements:write",
				);
				if (!auth.ok) return auth.response;
				const id = params.id?.trim() ?? "";
				if (!id) {
					return apiError(400, "invalid_id", "announcement id is invalid");
				}
				try {
					const deleted = await deleteAnnouncement(auth.actor, id);
					if (!deleted) {
						return apiError(
							404,
							"announcement_not_found",
							"announcement not found",
						);
					}
					return apiJson(
						{ deleted: true },
						{ cacheControl: "private, no-store" },
					);
				} catch (error) {
					return announcementApiError(error);
				}
			},
		},
	},
});
