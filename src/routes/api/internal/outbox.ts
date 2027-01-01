import { timingSafeEqual } from "node:crypto";
import { createFileRoute } from "@tanstack/react-router";

function safeEqual(left: string, right: string): boolean {
	const leftBuffer = Buffer.from(left, "utf8");
	const rightBuffer = Buffer.from(right, "utf8");
	return (
		leftBuffer.length === rightBuffer.length &&
		timingSafeEqual(leftBuffer, rightBuffer)
	);
}

function jsonResponse(status: number, body: unknown): Response {
	return new Response(JSON.stringify(body), {
		status,
		headers: {
			"Content-Type": "application/json; charset=utf-8",
			"Cache-Control": "no-store",
		},
	});
}

function authenticateCron(request: Request): boolean {
	const secret = process.env.CRON_SECRET?.trim();
	if (!secret) return false;
	const authorization = request.headers.get("authorization");
	const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1]?.trim();
	const provided = bearer || request.headers.get("x-cron-secret")?.trim() || "";
	return Boolean(provided) && safeEqual(provided, secret);
}

async function handleOutboxRequest(request: Request): Promise<Response> {
	if (!process.env.CRON_SECRET?.trim()) {
		return jsonResponse(503, {
			error: "CRON_SECRET is not configured",
		});
	}
	if (!authenticateCron(request)) {
		return jsonResponse(401, { error: "Unauthorized" });
	}
	const { processNotificationEmailOutbox } = await import(
		"@dam/notifications/outbox.server"
	);
	const { dispatchDueAnnouncements } = await import(
		"#/modules/notifications/application/announcement.service.server"
	);
	try {
		const announcements = await dispatchDueAnnouncements();
		const result = await processNotificationEmailOutbox({ limit: 20 });
		return jsonResponse(200, { ok: true, ...result, announcements });
	} catch (error) {
		console.error(
			"[outbox] cron process failed:",
			error instanceof Error ? error.message : error,
		);
		return jsonResponse(500, { error: "Outbox processing failed" });
	}
}

export const Route = createFileRoute("/api/internal/outbox")({
	server: {
		handlers: {
			GET: ({ request }) => handleOutboxRequest(request),
			POST: ({ request }) => handleOutboxRequest(request),
		},
	},
});
