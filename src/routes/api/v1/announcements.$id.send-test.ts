import { apiError, apiJson } from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { sendAnnouncementTest } from "#/modules/notifications/application/announcement.service.server";
import {
	announcementApiError,
	readAnnouncementJsonBody,
	resolveAnnouncementApiActor,
} from "#/modules/notifications/application/announcement-api.server";

export const Route = createFileRoute("/api/v1/announcements/$id/send-test")({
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
				const rawEmail = parsedBody.body.email;
				if (rawEmail !== undefined && typeof rawEmail !== "string") {
					return apiError(400, "invalid_body", "email must be a string");
				}
				try {
					const result = await sendAnnouncementTest(auth.actor, id, {
						email: rawEmail,
					});
					return apiJson(result, { cacheControl: "private, no-store" });
				} catch (error) {
					return announcementApiError(error);
				}
			},
		},
	},
});
