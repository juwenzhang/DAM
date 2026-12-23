import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getNotificationsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { getNotificationSummaryForActor } = await import(
			"#/modules/notifications/application/notification.service.server"
		);
		return getNotificationSummaryForActor(await getRequestActor());
	},
);

export const getUnreadNotificationCountFn = createServerFn({
	method: "GET",
}).handler(async () => {
	const { getRequestActor } = await import(
		"#/modules/auth/application/actor.service.server"
	);
	const { getUnreadNotificationCountForActor } = await import(
		"#/modules/notifications/application/notification.service.server"
	);
	return {
		count: await getUnreadNotificationCountForActor(await getRequestActor()),
	};
});

const idSchema = z.object({ id: z.string().trim().min(1).max(64) });

export const markNotificationReadFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = idSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的通知 ID");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { markNotificationReadForActor } = await import(
			"#/modules/notifications/application/notification.service.server"
		);
		return {
			updated: await markNotificationReadForActor(
				await getRequestActor(),
				ctx.data.id,
			),
		};
	});

export const markAllNotificationsReadFn = createServerFn({
	method: "POST",
}).handler(async () => {
	const { getRequestActor } = await import(
		"#/modules/auth/application/actor.service.server"
	);
	const { markAllNotificationsReadForActor } = await import(
		"#/modules/notifications/application/notification.service.server"
	);
	return {
		updated: await markAllNotificationsReadForActor(await getRequestActor()),
	};
});
