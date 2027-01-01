import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { cancelAnnouncement } from "#/modules/notifications/application/announcement.service.server";
import {
	announcementApiError,
	resolveAnnouncementApiActor,
} from "#/modules/notifications/application/announcement-api.server";

export const Route = createFileRoute("/api/v1/announcements/$id/cancel")({
	server: {
		handlers: {
			POST: async ({ request, params }) => {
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
					const announcement = await cancelAnnouncement(auth.actor, id);
					return apiJson(
						{ announcement },
						{ cacheControl: "private, no-store" },
					);
				} catch (error) {
					return announcementApiError(error);
				}
			},
		},
	},
});
