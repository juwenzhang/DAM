import type {
	AnnouncementAudience,
	AnnouncementChannel,
	AnnouncementKind,
	AnnouncementRecipientStatus,
	AnnouncementSource,
	AnnouncementStatus,
} from "@dam/domain/notifications/announcement";
import {
	ANNOUNCEMENT_CHANNELS,
	ANNOUNCEMENT_KINDS,
	ANNOUNCEMENT_SOURCES,
	isValidAnnouncementEmail,
} from "@dam/domain/notifications/announcement";
import { z } from "zod";

export type {
	AnnouncementAudience,
	AnnouncementChannel,
	AnnouncementKind,
	AnnouncementRecipientStatus,
	AnnouncementSource,
	AnnouncementStatus,
} from "@dam/domain/notifications/announcement";
export {
	ANNOUNCEMENT_CHANNELS,
	ANNOUNCEMENT_KIND_META,
	ANNOUNCEMENT_KINDS,
	ANNOUNCEMENT_RECIPIENT_STATUSES,
	ANNOUNCEMENT_SOURCES,
	ANNOUNCEMENT_STATUSES,
	announcementStatusAfterDispatch,
	buildAnnouncementNotificationBody,
	buildAnnouncementSubject,
	normalizeAnnouncementChannels,
	normalizeAnnouncementKind,
} from "@dam/domain/notifications/announcement";

const loginSchema = z.string().trim().min(1).max(64);
const emailSchema = z
	.string()
	.trim()
	.max(254)
	.refine(isValidAnnouncementEmail, { message: "邮箱格式不正确" });

export const announcementAudienceSchema = z.discriminatedUnion("type", [
	z.object({ type: z.literal("all") }),
	z.object({ type: z.literal("owners") }),
	z.object({
		type: z.literal("logins"),
		logins: z.array(loginSchema).min(1).max(200),
	}),
	z.object({
		type: z.literal("emails"),
		emails: z.array(emailSchema).min(1).max(200),
	}),
]);

export const createAnnouncementSchema = z.object({
	title: z.string().trim().min(1).max(160),
	summary: z.string().trim().max(400).optional(),
	bodyMarkdown: z.string().trim().min(1).max(20_000),
	link: z.string().trim().max(500).nullable().optional(),
	kind: z.enum(ANNOUNCEMENT_KINDS).optional(),
	channels: z
		.array(z.enum(ANNOUNCEMENT_CHANNELS))
		.min(1)
		.max(ANNOUNCEMENT_CHANNELS.length)
		.optional(),
	audience: announcementAudienceSchema.optional(),
	scheduledAt: z.string().trim().min(1).max(64).nullable().optional(),
	aiSummary: z.string().trim().max(4_000).nullable().optional(),
	source: z.enum(ANNOUNCEMENT_SOURCES).optional(),
	sourceRef: z.string().trim().min(1).max(200).nullable().optional(),
	dedupeKey: z.string().trim().min(1).max(200).nullable().optional(),
	mode: z.enum(["draft", "publish"]).optional(),
});

export const updateAnnouncementSchema = z.object({
	title: z.string().trim().min(1).max(160).optional(),
	summary: z.string().trim().max(400).optional(),
	bodyMarkdown: z.string().trim().min(1).max(20_000).optional(),
	link: z.string().trim().max(500).nullable().optional(),
	kind: z.enum(ANNOUNCEMENT_KINDS).optional(),
	channels: z
		.array(z.enum(ANNOUNCEMENT_CHANNELS))
		.min(1)
		.max(ANNOUNCEMENT_CHANNELS.length)
		.optional(),
	audience: announcementAudienceSchema.optional(),
	scheduledAt: z.string().trim().max(64).nullable().optional(),
	aiSummary: z.string().trim().max(4_000).nullable().optional(),
});

export type CreateAnnouncementInput = z.infer<typeof createAnnouncementSchema>;
export type UpdateAnnouncementInput = z.infer<typeof updateAnnouncementSchema>;

export interface AnnouncementView {
	id: string;
	title: string;
	summary: string;
	bodyMarkdown: string;
	link: string | null;
	kind: AnnouncementKind;
	status: AnnouncementStatus;
	channels: AnnouncementChannel[];
	audience: AnnouncementAudience;
	source: AnnouncementSource;
	sourceRef: string | null;
	aiSummary: string | null;
	dedupeKey: string | null;
	scheduledAt: string | null;
	sentAt: string | null;
	createdAt: string;
	updatedAt: string;
	createdByLogin: string | null;
	updatedByLogin: string | null;
	recipientCount: number;
	sentCount: number;
	failedCount: number;
	skippedCount: number;
}

export interface AnnouncementRecipientView {
	id: string;
	announcementId: string;
	userId: string | null;
	login: string | null;
	email: string | null;
	status: AnnouncementRecipientStatus;
	channelsSent: AnnouncementChannel[];
	notificationId: string | null;
	error: string | null;
	sentAt: string | null;
	createdAt: string;
}

export interface AnnouncementAudiencePreview {
	total: number;
	inAppRecipients: number;
	emailRecipients: number;
	sample: Array<{
		login: string | null;
		email: string | null;
	}>;
}

export interface AnnouncementPreviewView {
	subject: string;
	title: string;
	summary: string;
	aiSummary: string | null;
	bodyText: string;
	bodyHtml: string;
	notificationBody: string;
	linkUrl: string;
	audience: AnnouncementAudience;
	audiencePreview: AnnouncementAudiencePreview;
	channels: AnnouncementChannel[];
}

export interface AnnouncementCreateResult {
	announcement: AnnouncementView;
	deduped: boolean;
}

export interface AnnouncementTestResult {
	status: "sent" | "skipped" | "failed";
	to: string | null;
	id?: string;
	reason?: string;
	error?: string;
}

export interface AnnouncementListResult {
	items: AnnouncementView[];
	total: number;
}

export interface AnnouncementRecipientListResult {
	items: AnnouncementRecipientView[];
	total: number;
}
