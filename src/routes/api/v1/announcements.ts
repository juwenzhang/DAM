import { createAnnouncementSchema } from "@dam/contracts/notifications/announcement";
import {
	apiError,
	apiJson,
	parseIntQuery,
} from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	createAnnouncement,
	listAnnouncements,
} from "#/modules/notifications/application/announcement.service.server";
import {
	announcementApiError,
	readAnnouncementJsonBody,
	resolveAnnouncementApiActor,
} from "#/modules/notifications/application/announcement-api.server";

const VALID_STATUSES = new Set([
	"draft",
	"scheduled",
	"sending",
	"sent",
	"failed",
	"cancelled",
]);

export const Route = createFileRoute("/api/v1/announcements")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const auth = await resolveAnnouncementApiActor(
					request,
					"announcements:read",
				);
				if (!auth.ok) return auth.response;
				const url = new URL(request.url);
				const status = url.searchParams.get("status")?.trim() || undefined;
				if (status && !VALID_STATUSES.has(status)) {
					return apiError(
						400,
						"invalid_query",
						`status must be one of: ${Array.from(VALID_STATUSES).join(", ")}`,
					);
				}
				const limit = parseIntQuery(url.searchParams, "limit", {
					defaultValue: 50,
					min: 1,
					max: 100,
				});
				if (!limit.ok) {
					return apiError(400, "invalid_query", limit.message);
				}
				try {
					const result = await listAnnouncements(auth.actor, {
						status,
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

			POST: async ({ request }) => {
				const auth = await resolveAnnouncementApiActor(
					request,
					"announcements:write",
				);
				if (!auth.ok) return auth.response;
				const parsedBody = await readAnnouncementJsonBody(request);
				if (!parsedBody.ok) return parsedBody.response;
				const body = parsedBody.body;
				const parsed = createAnnouncementSchema.safeParse(body);
				if (!parsed.success) {
					return apiError(
						400,
						"invalid_body",
						parsed.error.issues[0]?.message ?? "Invalid request body",
						parsed.error.issues,
					);
				}
				if (parsed.data.mode === "publish") {
					const sendAuth = await resolveAnnouncementApiActor(
						request,
						"announcements:send",
					);
					if (!sendAuth.ok) return sendAuth.response;
				}
				try {
					const result = await createAnnouncement(auth.actor, parsed.data);
					return apiJson(result, {
						status: result.deduped ? 200 : 201,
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
