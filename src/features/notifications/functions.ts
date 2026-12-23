import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export const getNotificationsFn = createServerFn({ method: "GET" }).handler(
	async () => {
		const { getViewer } = await import(
			"#/modules/auth/application/auth.service.server"
		);
		const viewer = await getViewer();
		if (!viewer.signedIn) return { signedIn: false as const, items: [] };
		const { findSiteUserId } = await import(
			"#/modules/users/infrastructure/users.server"
		);
		const userId = await findSiteUserId(viewer);
		if (!userId) return { signedIn: true as const, items: [], unread: 0 };
		const { getUnreadNotificationCount, listNotifications } = await import(
			"./notifications.server"
		);
		const [items, unread] = await Promise.all([
			listNotifications(userId, 20),
			getUnreadNotificationCount(userId),
		]);
		return { signedIn: true as const, items, unread };
	},
);

export const getUnreadNotificationCountFn = createServerFn({
	method: "GET",
}).handler(async () => {
	const { getViewer } = await import(
		"#/modules/auth/application/auth.service.server"
	);
	const viewer = await getViewer();
	if (!viewer.signedIn) return { count: 0 };
	const { findSiteUserId } = await import(
		"#/modules/users/infrastructure/users.server"
	);
	const userId = await findSiteUserId(viewer);
	if (!userId) return { count: 0 };
	const { getUnreadNotificationCount } = await import("./notifications.server");
	return { count: await getUnreadNotificationCount(userId) };
});

const idSchema = z.object({ id: z.string().trim().min(1).max(64) });

export const markNotificationReadFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = idSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的通知 ID");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { getViewer } = await import(
			"#/modules/auth/application/auth.service.server"
		);
		const viewer = await getViewer();
		if (!viewer.signedIn) throw new Error("请先登录");
		const { findSiteUserId } = await import(
			"#/modules/users/infrastructure/users.server"
		);
		const userId = await findSiteUserId(viewer);
		if (!userId) return { updated: false };
		const { markNotificationRead } = await import("./notifications.server");
		return { updated: await markNotificationRead(userId, ctx.data.id) };
	});

export const markAllNotificationsReadFn = createServerFn({
	method: "POST",
}).handler(async () => {
	const { getViewer } = await import(
		"#/modules/auth/application/auth.service.server"
	);
	const viewer = await getViewer();
	if (!viewer.signedIn) throw new Error("请先登录");
	const { findSiteUserId } = await import(
		"#/modules/users/infrastructure/users.server"
	);
	const userId = await findSiteUserId(viewer);
	if (!userId) return { updated: 0 };
	const { markAllNotificationsRead } = await import("./notifications.server");
	return { updated: await markAllNotificationsRead(userId) };
});
