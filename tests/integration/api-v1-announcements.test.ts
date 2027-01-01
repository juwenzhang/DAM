import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/http/api-rate-limit.server", () => ({
	enforceApiRateLimit: rstest.fn(),
}));

rstest.mock("#/modules/auth/application/actor.service.server", () => ({
	getRequestActor: rstest.fn(),
}));

rstest.mock("#/modules/auth/infrastructure/api-keys.server", () => ({
	API_KEY_PREFIX: "dam_key_",
	resolveApiKeyActor: rstest.fn(),
}));

rstest.mock(
	"#/modules/notifications/application/announcement.service.server",
	() => {
		class AnnouncementNotFoundError extends Error {
			constructor(message = "通知消息不存在") {
				super(message);
				this.name = "AnnouncementNotFoundError";
			}
		}
		return {
			AnnouncementNotFoundError,
			cancelAnnouncement: rstest.fn(),
			createAnnouncement: rstest.fn(),
			deleteAnnouncement: rstest.fn(),
			getAnnouncementForActor: rstest.fn(),
			listAnnouncementRecipients: rstest.fn(),
			listAnnouncements: rstest.fn(),
			sendAnnouncement: rstest.fn(),
			sendAnnouncementTest: rstest.fn(),
			updateAnnouncement: rstest.fn(),
		};
	},
);

import { ActorForbiddenError } from "@dam/contracts/auth/actor";
import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { getRequestActor } from "#/modules/auth/application/actor.service.server";
import { resolveApiKeyActor } from "#/modules/auth/infrastructure/api-keys.server";
import {
	AnnouncementNotFoundError,
	cancelAnnouncement,
	createAnnouncement,
	deleteAnnouncement,
	getAnnouncementForActor,
	listAnnouncementRecipients,
	listAnnouncements,
	sendAnnouncement,
	sendAnnouncementTest,
	updateAnnouncement,
} from "#/modules/notifications/application/announcement.service.server";
import { Route as AnnouncementListRoute } from "#/routes/api/v1/announcements";
import { Route as AnnouncementIdRoute } from "#/routes/api/v1/announcements.$id";
import { Route as AnnouncementCancelRoute } from "#/routes/api/v1/announcements.$id.cancel";
import { Route as AnnouncementRecipientsRoute } from "#/routes/api/v1/announcements.$id.recipients";
import { Route as AnnouncementSendRoute } from "#/routes/api/v1/announcements.$id.send";
import { Route as AnnouncementTestRoute } from "#/routes/api/v1/announcements.$id.send-test";
import {
	emptyActor,
	getRouteHandlers,
	makeApiKeyActor,
	ownerActor,
	readJson,
	standardViewer,
} from "../helpers/api-v1-route";

const enforceApiRateLimitMock = rstest.mocked(enforceApiRateLimit);
const getRequestActorMock = rstest.mocked(getRequestActor);
const resolveApiKeyActorMock = rstest.mocked(resolveApiKeyActor);
const cancelAnnouncementMock = rstest.mocked(cancelAnnouncement);
const createAnnouncementMock = rstest.mocked(createAnnouncement);
const deleteAnnouncementMock = rstest.mocked(deleteAnnouncement);
const getAnnouncementMock = rstest.mocked(getAnnouncementForActor);
const listRecipientsMock = rstest.mocked(listAnnouncementRecipients);
const listAnnouncementsMock = rstest.mocked(listAnnouncements);
const sendAnnouncementMock = rstest.mocked(sendAnnouncement);
const sendAnnouncementTestMock = rstest.mocked(sendAnnouncementTest);
const updateAnnouncementMock = rstest.mocked(updateAnnouncement);

const listHandlers = getRouteHandlers(AnnouncementListRoute);
const idHandlers = getRouteHandlers(AnnouncementIdRoute);
const sendHandlers = getRouteHandlers(AnnouncementSendRoute);
const testHandlers = getRouteHandlers(AnnouncementTestRoute);
const cancelHandlers = getRouteHandlers(AnnouncementCancelRoute);
const recipientsHandlers = getRouteHandlers(AnnouncementRecipientsRoute);

const announcement = {
	id: "ann-1",
	title: "DAM 更新",
	summary: "本次更新内容",
	bodyMarkdown: "## 内容",
	link: "/",
	kind: "release",
	status: "draft",
	channels: ["in_app", "email"],
	audience: { type: "all" },
	source: "api",
	sourceRef: null,
	aiSummary: null,
	dedupeKey: null,
	scheduledAt: null,
	sentAt: null,
	createdAt: "2027-01-01T00:00:00.000Z",
	updatedAt: "2027-01-01T00:00:00.000Z",
	createdByLogin: "luhanxin",
	updatedByLogin: "luhanxin",
	recipientCount: 0,
	sentCount: 0,
	failedCount: 0,
	skippedCount: 0,
};

const recipient = {
	id: "rcp-1",
	announcementId: "ann-1",
	userId: "user-1",
	login: "alice",
	email: "alice@example.com",
	status: "pending",
	channelsSent: [],
	notificationId: null,
	error: null,
	sentAt: null,
	createdAt: "2027-01-01T00:00:00.000Z",
};

function jsonRequest(url: string, method = "POST", body = "{}") {
	return new Request(url, {
		method,
		headers: { "content-type": "application/json" },
		body,
	});
}

function apiKeyRequest(url: string, method = "POST", body = "{}") {
	return new Request(url, {
		method,
		headers: {
			"content-type": "application/json",
			authorization: "Bearer dam_key_valid",
		},
		body: method === "GET" || method === "DELETE" ? undefined : body,
	});
}

describe("/api/v1/announcements", () => {
	beforeEach(() => {
		enforceApiRateLimitMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(emptyActor());
		resolveApiKeyActorMock.mockResolvedValue(null);
		listAnnouncementsMock.mockResolvedValue({
			items: [announcement],
			total: 1,
		} as never);
		createAnnouncementMock.mockResolvedValue({
			announcement,
			deduped: false,
		} as never);
		getAnnouncementMock.mockResolvedValue(announcement as never);
		updateAnnouncementMock.mockResolvedValue(announcement as never);
		deleteAnnouncementMock.mockResolvedValue(true);
		sendAnnouncementMock.mockResolvedValue({
			...announcement,
			status: "sending",
		} as never);
		sendAnnouncementTestMock.mockResolvedValue({
			status: "sent",
			to: "owner@example.com",
			id: "email-1",
		} as never);
		cancelAnnouncementMock.mockResolvedValue({
			...announcement,
			status: "cancelled",
		} as never);
		listRecipientsMock.mockResolvedValue({
			items: [recipient],
			total: 1,
		} as never);
	});

	test("GET 校验登录态、scope 与查询参数", async () => {
		const unauthenticated = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/announcements"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["announcements:write"]),
		);
		const denied = await listHandlers.GET({
			request: apiKeyRequest("https://dam.test/api/v1/announcements", "GET"),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: announcements:read",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidStatus = await listHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/announcements?status=weird",
			),
		});
		expect(invalidStatus.status).toBe(400);
		expect((await readJson(invalidStatus)).error).toMatchObject({
			code: "invalid_query",
		});

		const invalidLimit = await listHandlers.GET({
			request: new Request("https://dam.test/api/v1/announcements?limit=500"),
		});
		expect(invalidLimit.status).toBe(400);
		expect((await readJson(invalidLimit)).error).toMatchObject({
			code: "invalid_query",
		});
	});

	test("GET 返回列表并带私有缓存头", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const response = await listHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/announcements?status=draft&limit=10",
			),
		});
		expect(response.status).toBe(200);
		expect(response.headers.get("Cache-Control")).toBe("private, no-store");
		expect(response.headers.get("Vary")).toBe("Cookie, Authorization");
		expect(await readJson(response)).toMatchObject({
			data: { items: [announcement], total: 1 },
		});
		expect(listAnnouncementsMock).toHaveBeenCalledWith(ownerActor, {
			status: "draft",
			limit: 10,
		});
	});

	test("POST 校验登录态、scope、JSON 与 schema", async () => {
		const unauthenticated = await listHandlers.POST({
			request: jsonRequest("https://dam.test/api/v1/announcements"),
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["announcements:read"]),
		);
		const denied = await listHandlers.POST({
			request: apiKeyRequest("https://dam.test/api/v1/announcements"),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: announcements:write",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidJson = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements",
				"POST",
				"{",
			),
		});
		expect(invalidJson.status).toBe(400);
		expect((await readJson(invalidJson)).error).toMatchObject({
			code: "invalid_json",
		});

		for (const body of [
			{},
			{ title: "", bodyMarkdown: "x" },
			{ title: "标题", bodyMarkdown: "" },
			{ title: "标题", bodyMarkdown: "正文", channels: [] },
			{ title: "标题", bodyMarkdown: "正文", audience: { type: "emails" } },
			{ title: "标题", bodyMarkdown: "正文", mode: "now" },
		]) {
			const invalid = await listHandlers.POST({
				request: jsonRequest(
					"https://dam.test/api/v1/announcements",
					"POST",
					JSON.stringify(body),
				),
			});
			expect(invalid.status).toBe(400);
			expect((await readJson(invalid)).error).toMatchObject({
				code: "invalid_body",
			});
		}
		expect(createAnnouncementMock).not.toHaveBeenCalled();
	});

	test("POST publish 额外要求 announcements:send scope", async () => {
		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["announcements:write"]),
		);
		const denied = await listHandlers.POST({
			request: apiKeyRequest(
				"https://dam.test/api/v1/announcements",
				"POST",
				JSON.stringify({
					title: "标题",
					bodyMarkdown: "正文",
					mode: "publish",
				}),
			),
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: announcements:send",
		});
		expect(createAnnouncementMock).not.toHaveBeenCalled();

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["announcements:write", "announcements:send"]),
		);
		const ok = await listHandlers.POST({
			request: apiKeyRequest(
				"https://dam.test/api/v1/announcements",
				"POST",
				JSON.stringify({
					title: "标题",
					bodyMarkdown: "正文",
					mode: "publish",
				}),
			),
		});
		expect(ok.status).toBe(201);
		expect(createAnnouncementMock).toHaveBeenCalledWith(
			expect.objectContaining({ kind: "api-key" }),
			expect.objectContaining({ title: "标题", mode: "publish" }),
		);
	});

	test("POST 新建返回 201，dedupe 命中返回 200", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const created = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements",
				"POST",
				JSON.stringify({
					title: "DAM 更新",
					bodyMarkdown: "## 内容",
					dedupeKey: "github-release:abc",
				}),
			),
		});
		expect(created.status).toBe(201);
		expect(await readJson(created)).toMatchObject({
			data: { announcement, deduped: false },
		});

		createAnnouncementMock.mockResolvedValueOnce({
			announcement,
			deduped: true,
		} as never);
		const deduped = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements",
				"POST",
				JSON.stringify({
					title: "DAM 更新",
					bodyMarkdown: "## 内容",
					dedupeKey: "github-release:abc",
				}),
			),
		});
		expect(deduped.status).toBe(200);
		expect(await readJson(deduped)).toMatchObject({
			data: { deduped: true },
		});
	});

	test("POST 将权限错误映射为 403", async () => {
		getRequestActorMock.mockResolvedValue(standardViewer);
		createAnnouncementMock.mockRejectedValueOnce(
			new ActorForbiddenError("仅站点所有者可管理通知消息"),
		);
		const forbidden = await listHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements",
				"POST",
				JSON.stringify({ title: "标题", bodyMarkdown: "正文" }),
			),
		});
		expect(forbidden.status).toBe(403);
		expect((await readJson(forbidden)).error).toMatchObject({
			code: "forbidden",
		});
	});

	test("GET/PATCH/DELETE 单个通知消息", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidId = await idHandlers.GET({
			request: new Request("https://dam.test/api/v1/announcements/"),
			params: { id: " " },
		});
		expect(invalidId.status).toBe(400);
		expect((await readJson(invalidId)).error).toMatchObject({
			code: "invalid_id",
		});

		getAnnouncementMock.mockResolvedValueOnce(null);
		const missing = await idHandlers.GET({
			request: new Request("https://dam.test/api/v1/announcements/missing"),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
		expect((await readJson(missing)).error).toMatchObject({
			code: "announcement_not_found",
		});

		const detail = await idHandlers.GET({
			request: new Request("https://dam.test/api/v1/announcements/ann-1"),
			params: { id: "ann-1" },
		});
		expect(detail.status).toBe(200);
		expect(await readJson(detail)).toMatchObject({
			data: { announcement },
		});

		getAnnouncementMock.mockRejectedValueOnce(
			new AnnouncementNotFoundError("通知消息不存在"),
		);
		const notFound = await idHandlers.GET({
			request: new Request("https://dam.test/api/v1/announcements/gone"),
			params: { id: "gone" },
		});
		expect(notFound.status).toBe(404);

		const patched = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements/ann-1",
				"PATCH",
				JSON.stringify({ title: "新标题" }),
			),
			params: { id: "ann-1" },
		});
		expect(patched.status).toBe(200);
		expect(updateAnnouncementMock).toHaveBeenCalledWith(ownerActor, "ann-1", {
			title: "新标题",
		});

		const invalidPatch = await idHandlers.PATCH({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements/ann-1",
				"PATCH",
				JSON.stringify({ title: "" }),
			),
			params: { id: "ann-1" },
		});
		expect(invalidPatch.status).toBe(400);
		expect((await readJson(invalidPatch)).error).toMatchObject({
			code: "invalid_body",
		});

		const deleted = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/announcements/ann-1", {
				method: "DELETE",
			}),
			params: { id: "ann-1" },
		});
		expect(deleted.status).toBe(200);
		expect(await readJson(deleted)).toMatchObject({
			data: { deleted: true },
		});

		deleteAnnouncementMock.mockResolvedValueOnce(false);
		const deleteMissing = await idHandlers.DELETE({
			request: new Request("https://dam.test/api/v1/announcements/missing", {
				method: "DELETE",
			}),
			params: { id: "missing" },
		});
		expect(deleteMissing.status).toBe(404);
	});

	test("PATCH/DELETE 拒绝缺少 scope 的 API Key", async () => {
		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["announcements:read"]),
		);
		const patched = await idHandlers.PATCH({
			request: apiKeyRequest(
				"https://dam.test/api/v1/announcements/ann-1",
				"PATCH",
				JSON.stringify({ title: "新标题" }),
			),
			params: { id: "ann-1" },
		});
		expect(patched.status).toBe(403);
		expect((await readJson(patched)).error).toMatchObject({
			code: "insufficient_scope",
		});

		const deleted = await idHandlers.DELETE({
			request: apiKeyRequest(
				"https://dam.test/api/v1/announcements/ann-1",
				"DELETE",
			),
			params: { id: "ann-1" },
		});
		expect(deleted.status).toBe(403);
	});

	test("POST /:id/send 校验 scope 与 scheduledAt 并支持空请求体", async () => {
		const unauthenticated = await sendHandlers.POST({
			request: new Request("https://dam.test/api/v1/announcements/ann-1/send", {
				method: "POST",
			}),
			params: { id: "ann-1" },
		});
		expect(unauthenticated.status).toBe(401);

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["announcements:write"]),
		);
		const denied = await sendHandlers.POST({
			request: apiKeyRequest(
				"https://dam.test/api/v1/announcements/ann-1/send",
				"POST",
			),
			params: { id: "ann-1" },
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: announcements:send",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidScheduledAt = await sendHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements/ann-1/send",
				"POST",
				JSON.stringify({ scheduledAt: 123 }),
			),
			params: { id: "ann-1" },
		});
		expect(invalidScheduledAt.status).toBe(400);
		expect((await readJson(invalidScheduledAt)).error).toMatchObject({
			code: "invalid_body",
		});

		const ok = await sendHandlers.POST({
			request: new Request("https://dam.test/api/v1/announcements/ann-1/send", {
				method: "POST",
			}),
			params: { id: "ann-1" },
		});
		expect(ok.status).toBe(200);
		expect(sendAnnouncementMock).toHaveBeenCalledWith(ownerActor, "ann-1", {
			scheduledAt: undefined,
		});

		const scheduled = await sendHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements/ann-1/send",
				"POST",
				JSON.stringify({ scheduledAt: "2027-02-01T00:00:00.000Z" }),
			),
			params: { id: "ann-1" },
		});
		expect(scheduled.status).toBe(200);
		expect(sendAnnouncementMock).toHaveBeenLastCalledWith(ownerActor, "ann-1", {
			scheduledAt: "2027-02-01T00:00:00.000Z",
		});

		sendAnnouncementMock.mockRejectedValueOnce(
			new AnnouncementNotFoundError("通知消息不存在"),
		);
		const missing = await sendHandlers.POST({
			request: new Request(
				"https://dam.test/api/v1/announcements/missing/send",
				{ method: "POST" },
			),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
	});

	test("POST /:id/send-test 校验 scope 与 email 并返回结果", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidEmail = await testHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements/ann-1/send-test",
				"POST",
				JSON.stringify({ email: 1 }),
			),
			params: { id: "ann-1" },
		});
		expect(invalidEmail.status).toBe(400);
		expect((await readJson(invalidEmail)).error).toMatchObject({
			code: "invalid_body",
		});

		const ok = await testHandlers.POST({
			request: jsonRequest(
				"https://dam.test/api/v1/announcements/ann-1/send-test",
				"POST",
				JSON.stringify({ email: "owner@example.com" }),
			),
			params: { id: "ann-1" },
		});
		expect(ok.status).toBe(200);
		expect(sendAnnouncementTestMock).toHaveBeenCalledWith(ownerActor, "ann-1", {
			email: "owner@example.com",
		});
		expect(await readJson(ok)).toMatchObject({
			data: { status: "sent", to: "owner@example.com", id: "email-1" },
		});
	});

	test("POST /:id/cancel 要求 announcements:write 并处理不存在", async () => {
		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["announcements:send"]),
		);
		const denied = await cancelHandlers.POST({
			request: apiKeyRequest(
				"https://dam.test/api/v1/announcements/ann-1/cancel",
				"POST",
			),
			params: { id: "ann-1" },
		});
		expect(denied.status).toBe(403);
		expect((await readJson(denied)).error).toMatchObject({
			code: "insufficient_scope",
			message: "API key lacks scope: announcements:write",
		});

		resolveApiKeyActorMock.mockResolvedValue(null);
		getRequestActorMock.mockResolvedValue(ownerActor);
		const ok = await cancelHandlers.POST({
			request: new Request(
				"https://dam.test/api/v1/announcements/ann-1/cancel",
				{ method: "POST" },
			),
			params: { id: "ann-1" },
		});
		expect(ok.status).toBe(200);
		expect(cancelAnnouncementMock).toHaveBeenCalledWith(ownerActor, "ann-1");
		expect(await readJson(ok)).toMatchObject({
			data: { announcement: { id: "ann-1", status: "cancelled" } },
		});

		cancelAnnouncementMock.mockRejectedValueOnce(
			new AnnouncementNotFoundError("通知消息不存在"),
		);
		const missing = await cancelHandlers.POST({
			request: new Request(
				"https://dam.test/api/v1/announcements/missing/cancel",
				{ method: "POST" },
			),
			params: { id: "missing" },
		});
		expect(missing.status).toBe(404);
	});

	test("GET /:id/recipients 校验参数与 scope", async () => {
		getRequestActorMock.mockResolvedValue(ownerActor);
		const invalidLimit = await recipientsHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/announcements/ann-1/recipients?limit=501",
			),
			params: { id: "ann-1" },
		});
		expect(invalidLimit.status).toBe(400);
		expect((await readJson(invalidLimit)).error).toMatchObject({
			code: "invalid_query",
		});

		const ok = await recipientsHandlers.GET({
			request: new Request(
				"https://dam.test/api/v1/announcements/ann-1/recipients?limit=10",
			),
			params: { id: "ann-1" },
		});
		expect(ok.status).toBe(200);
		expect(ok.headers.get("Cache-Control")).toBe("private, no-store");
		expect(listRecipientsMock).toHaveBeenCalledWith(ownerActor, "ann-1", {
			limit: 10,
		});
		expect(await readJson(ok)).toMatchObject({
			data: { items: [recipient], total: 1 },
		});

		resolveApiKeyActorMock.mockResolvedValue(
			makeApiKeyActor(["announcements:write"]),
		);
		const denied = await recipientsHandlers.GET({
			request: apiKeyRequest(
				"https://dam.test/api/v1/announcements/ann-1/recipients",
				"GET",
			),
			params: { id: "ann-1" },
		});
		expect(denied.status).toBe(403);
	});
});
