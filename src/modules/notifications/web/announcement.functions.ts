import {
	type AnnouncementCreateResult,
	type AnnouncementListResult,
	type AnnouncementPreviewView,
	type AnnouncementRecipientListResult,
	type AnnouncementTestResult,
	type AnnouncementView,
	createAnnouncementSchema,
	updateAnnouncementSchema,
} from "@dam/contracts/notifications/announcement";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const idSchema = z.object({ id: z.string().trim().min(1).max(64) });

export const listAnnouncementsFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<
		| ({ allowed: true } & AnnouncementListResult)
		| { allowed: false; items: AnnouncementView[]; total: number }
	> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const actor = await getRequestActor();
		if (!actor.isOwner) {
			return { allowed: false as const, items: [], total: 0 };
		}
		const { listAnnouncements } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		const result = await listAnnouncements(actor);
		return { allowed: true as const, ...result };
	},
);

export const createAnnouncementFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = createAnnouncementSchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message ?? "通知消息参数不合法");
		}
		return parsed.data;
	})
	.handler(async (ctx): Promise<AnnouncementCreateResult> => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { createAnnouncement } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		return createAnnouncement(await requireOwnerActor(), ctx.data);
	});

const updateAnnouncementInputSchema = z.object({
	id: z.string().trim().min(1).max(64),
	data: updateAnnouncementSchema,
});

export const updateAnnouncementFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = updateAnnouncementInputSchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message ?? "通知消息参数不合法");
		}
		return parsed.data;
	})
	.handler(async (ctx): Promise<AnnouncementView> => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { updateAnnouncement } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		return updateAnnouncement(
			await requireOwnerActor(),
			ctx.data.id,
			ctx.data.data,
		);
	});

export const deleteAnnouncementFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = idSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的通知消息 ID");
		return parsed.data;
	})
	.handler(async (ctx): Promise<{ deleted: boolean }> => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { deleteAnnouncement } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		return {
			deleted: await deleteAnnouncement(await requireOwnerActor(), ctx.data.id),
		};
	});

const sendAnnouncementInputSchema = idSchema.extend({
	scheduledAt: z.string().trim().min(1).max(64).nullable().optional(),
});

export const sendAnnouncementFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = sendAnnouncementInputSchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message ?? "发送参数不合法");
		}
		return parsed.data;
	})
	.handler(async (ctx): Promise<{ announcement: AnnouncementView }> => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { sendAnnouncement } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		const announcement = await sendAnnouncement(
			await requireOwnerActor(),
			ctx.data.id,
			ctx.data.scheduledAt !== undefined
				? { scheduledAt: ctx.data.scheduledAt }
				: {},
		);
		return { announcement };
	});

export const cancelAnnouncementFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = idSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的通知消息 ID");
		return parsed.data;
	})
	.handler(async (ctx): Promise<{ announcement: AnnouncementView }> => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { cancelAnnouncement } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		return {
			announcement: await cancelAnnouncement(
				await requireOwnerActor(),
				ctx.data.id,
			),
		};
	});

export const retryAnnouncementFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = idSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的通知消息 ID");
		return parsed.data;
	})
	.handler(async (ctx) => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { retryAnnouncementForActor } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		return retryAnnouncementForActor(await requireOwnerActor(), ctx.data.id);
	});

const previewAnnouncementInputSchema = z.object({
	draft: z.record(z.string(), z.unknown()),
});

export const previewAnnouncementFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = previewAnnouncementInputSchema.safeParse(data);
		if (!parsed.success) throw new Error("预览参数不合法");
		return parsed.data;
	})
	.handler(async (ctx): Promise<AnnouncementPreviewView> => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { previewAnnouncement } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		return previewAnnouncement(await requireOwnerActor(), ctx.data.draft);
	});

const sendTestInputSchema = idSchema.extend({
	email: z.string().trim().max(254).optional(),
});

export const sendAnnouncementTestFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = sendTestInputSchema.safeParse(data);
		if (!parsed.success) {
			throw new Error(parsed.error.issues[0]?.message ?? "测试发送参数不合法");
		}
		return parsed.data;
	})
	.handler(async (ctx): Promise<AnnouncementTestResult> => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { sendAnnouncementTest } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		return sendAnnouncementTest(await requireOwnerActor(), ctx.data.id, {
			email: ctx.data.email,
		});
	});

export const listAnnouncementRecipientsFn = createServerFn({ method: "POST" })
	.validator((data: unknown) => {
		const parsed = idSchema.safeParse(data);
		if (!parsed.success) throw new Error("无效的通知消息 ID");
		return parsed.data;
	})
	.handler(async (ctx): Promise<AnnouncementRecipientListResult> => {
		const { requireOwnerActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { listAnnouncementRecipients } = await import(
			"#/modules/notifications/application/announcement.service.server"
		);
		return listAnnouncementRecipients(await requireOwnerActor(), ctx.data.id, {
			limit: 200,
		});
	});
