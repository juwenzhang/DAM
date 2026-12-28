import { isSignedInActor } from "@dam/contracts/auth/actor";
import {
	apiError,
	apiJson,
	parseIntQuery,
} from "@dam/server-kit/http/api-response.server";
import { createFileRoute } from "@tanstack/react-router";
import {
	apiErrorFromUnknown,
	apiKeyScopeError,
	resolveApiRequestActor,
} from "#/modules/auth/application/api-key-actor.server";
import { getNotificationSummaryForActor } from "#/modules/notifications/application/notification.service.server";

export const Route = createFileRoute("/api/v1/notifications")({
	server: {
		handlers: {
			GET: async ({ request }) => {
				const resolution = await resolveApiRequestActor(request);
				if (!resolution.ok) return resolution.response;
				const actor = resolution.actor;
				if (!isSignedInActor(actor)) {
					return apiError(401, "unauthorized", "Authentication required");
				}
				const scopeError = apiKeyScopeError(actor, "notifications:read");
				if (scopeError) return scopeError;
				const url = new URL(request.url);
				const limit = parseIntQuery(url.searchParams, "limit", {
					defaultValue: 20,
					min: 1,
					max: 50,
				});
				if (!limit.ok) {
					return apiError(400, "invalid_query", limit.message);
				}
				try {
					const summary = await getNotificationSummaryForActor(
						actor,
						limit.value,
					);
					return apiJson(
						{
							items: summary.items,
							unread: summary.unread,
						},
						{
							cacheControl: "private, no-store",
							headers: { Vary: "Cookie, Authorization" },
						},
					);
				} catch (error) {
					return apiErrorFromUnknown(error);
				}
			},
		},
	},
});
