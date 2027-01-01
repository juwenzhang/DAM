import {
	apiError,
	apiJson,
	parseIntQuery,
} from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import { listAnnouncementRecipients } from "#/modules/notifications/application/announcement.service.server";
import {
	announcementApiError,
	resolveAnnouncementApiActor,
} from "#/modules/notifications/application/announcement-api.server";

export const Route = createFileRoute("/api/v1/announcements/$id/recipients")({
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
				const url = new URL(request.url);
				const limit = parseIntQuery(url.searchParams, "limit", {
					defaultValue: 100,
					min: 1,
					max: 500,
				});
				if (!limit.ok) {
					return apiError(400, "invalid_query", limit.message);
				}
				try {
					const result = await listAnnouncementRecipients(auth.actor, id, {
						limit: limit.value,
					});
					return apiJson(result, {
						cacheControl: "private, no-store",
						headers: { Vary: "Cookie, Authorization" },
					});
				} catch (error) {
					return announcementApiError(error);
				}
			},
		},
	},
});
