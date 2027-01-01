import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { sendAnnouncement } from "#/modules/notifications/application/announcement.service.server";
import {
	announcementApiError,
	readAnnouncementJsonBody,
	resolveAnnouncementApiActor,
} from "#/modules/notifications/application/announcement-api.server";

export const Route = createFileRoute("/api/v1/announcements/$id/send")({
	server: {
		handlers: {
			POST: async ({ request, params }) => {
				const auth = await resolveAnnouncementApiActor(
					request,
					"announcements:send",
				);
				if (!auth.ok) return auth.response;
				const id = params.id?.trim() ?? "";
				if (!id) {
					return apiError(400, "invalid_id", "announcement id is invalid");
				}
				const parsedBody = await readAnnouncementJsonBody(request, {
					allowEmpty: true,
				});
				if (!parsedBody.ok) return parsedBody.response;
				const rawScheduledAt = parsedBody.body.scheduledAt;
				if (
					rawScheduledAt !== undefined &&
					rawScheduledAt !== null &&
					typeof rawScheduledAt !== "string"
				) {
					return apiError(
						400,
						"invalid_body",
						"scheduledAt must be an ISO datetime string or null",
					);
				}
				try {
					const announcement = await sendAnnouncement(auth.actor, id, {
						scheduledAt:
							rawScheduledAt === undefined
								? undefined
								: (rawScheduledAt as string | null),
					});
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
