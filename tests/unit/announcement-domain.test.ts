import {
	announcementRecipientKey,
	announcementStatusAfterDispatch,
	buildAnnouncementNotificationBody,
	buildAnnouncementSubject,
	isAnnouncementEditable,
	isAnnouncementSendable,
	isValidAnnouncementEmail,
	matchesAnnouncementAudience,
	normalizeAnnouncementAudience,
	normalizeAnnouncementChannels,
	normalizeAnnouncementDedupeKey,
	normalizeAnnouncementKind,
	normalizeAnnouncementLink,
	normalizeAnnouncementSource,
	resolveAnnouncementChannels,
	resolveAnnouncementRecipientChannels,
	stripAnnouncementMarkdown,
} from "@dam/domain/notifications/announcement";
import { describe, expect, test } from "@rstest/core";

describe("announcement 领域规则", () => {
	test("normalizeKind / source 容错回退", () => {
		expect(normalizeAnnouncementKind("release")).toBe("release");
		expect(normalizeAnnouncementKind("MAINTENANCE")).toBe("announcement");
		expect(normalizeAnnouncementKind(undefined)).toBe("announcement");
		expect(normalizeAnnouncementSource("github")).toBe("github");
		expect(normalizeAnnouncementSource("unknown")).toBe("manual");
	});

	test("通道规范化：去重、保序、空值回退默认", () => {
		expect(normalizeAnnouncementChannels(["email", "email", "sms"])).toEqual([
			"email",
		]);
		expect(resolveAnnouncementChannels(["email"])).toEqual(["email"]);
		expect(resolveAnnouncementChannels([])).toEqual(["in_app", "email"]);
		expect(resolveAnnouncementChannels(undefined)).toEqual(["in_app", "email"]);
	});

	test("收件人范围规范化：logins 小写去 @，emails 过滤非法，空集合回退站长", () => {
		expect(
			normalizeAnnouncementAudience({
				type: "logins",
				logins: ["@Luhanxin", "luhanxin", "Alex"],
			}),
		).toEqual({ type: "logins", logins: ["luhanxin", "alex"] });
		expect(
			normalizeAnnouncementAudience({
				type: "emails",
				emails: ["A@Example.com", "bad-email", "a@example.com"],
			}),
		).toEqual({ type: "emails", emails: ["a@example.com"] });
		expect(
			normalizeAnnouncementAudience({ type: "logins", logins: [] }),
		).toEqual({ type: "owners" });
		expect(
			normalizeAnnouncementAudience({ type: "emails", emails: ["bad"] }),
		).toEqual({ type: "owners" });
		expect(normalizeAnnouncementAudience(null)).toEqual({ type: "all" });
		expect(normalizeAnnouncementAudience({ type: "owners" })).toEqual({
			type: "owners",
		});
	});

	test("链接规范化只接受站内路径与 http(s)", () => {
		expect(normalizeAnnouncementLink(" /blog ")).toBe("/blog");
		expect(normalizeAnnouncementLink("https://example.com/a")).toBe(
			"https://example.com/a",
		);
		expect(normalizeAnnouncementLink("javascript:alert(1)")).toBeNull();
		expect(normalizeAnnouncementLink("//evil.com")).toBeNull();
		expect(normalizeAnnouncementLink("javascript:void(0)")).toBeNull();
		expect(normalizeAnnouncementLink("")).toBeNull();
	});

	test("dedupeKey 去空白与截断", () => {
		expect(normalizeAnnouncementDedupeKey(" release:abc ")).toBe("release:abc");
		expect(normalizeAnnouncementDedupeKey("   ")).toBeNull();
		expect(normalizeAnnouncementDedupeKey("x".repeat(300))?.length).toBe(200);
	});

	test("stripMarkdown 去除常见 Markdown 标记", () => {
		const text = stripAnnouncementMarkdown(
			"## 标题\n\n- **加粗** 与 [链接](https://example.com)\n- `code`\n\n```js\nconst a = 1;\n```",
		);
		expect(text).toContain("标题");
		expect(text).toContain("加粗");
		expect(text).toContain("链接");
		expect(text).toContain("code");
		expect(text).toContain("const a = 1;");
		expect(text).not.toContain("**");
		expect(text).not.toContain("https://example.com");
		expect(text).not.toContain("##");
	});

	test("站内通知正文拼接摘要与 AI 摘要并截断", () => {
		const body = buildAnnouncementNotificationBody({
			summary: "摘要",
			aiSummary: "AI 总结",
			bodyText: "正文",
		});
		expect(body).toBe("摘要\n\nAI 摘要：AI 总结\n\n正文");
		const long = buildAnnouncementNotificationBody({
			summary: "",
			aiSummary: "",
			bodyText: "a".repeat(3_000),
		});
		expect(long.length).toBe(2_000);
		expect(long.endsWith("…")).toBe(true);
	});

	test("邮件主题按类型加前缀且避免重复", () => {
		expect(buildAnnouncementSubject("release", "新增通知中心")).toBe(
			"[上线通知] 新增通知中心",
		);
		expect(buildAnnouncementSubject("release", "[上线通知] 已带前缀")).toBe(
			"[上线通知] 已带前缀",
		);
		expect(buildAnnouncementSubject("maintenance", "维护窗口")).toBe(
			"[维护通知] 维护窗口",
		);
	});

	test("按收件人范围匹配用户", () => {
		expect(matchesAnnouncementAudience({ type: "all" }, {})).toBe(true);
		expect(
			matchesAnnouncementAudience({ type: "owners" }, { role: "OWNER" }),
		).toBe(true);
		expect(
			matchesAnnouncementAudience({ type: "owners" }, { role: "user" }),
		).toBe(false);
		expect(
			matchesAnnouncementAudience(
				{ type: "logins", logins: ["luhanxin"] },
				{ githubLogin: "Luhanxin" },
			),
		).toBe(true);
		expect(
			matchesAnnouncementAudience(
				{ type: "emails", emails: ["a@example.com"] },
				{ email: "A@Example.com" },
			),
		).toBe(true);
		expect(
			matchesAnnouncementAudience(
				{ type: "emails", emails: ["a@example.com"] },
				{ email: null },
			),
		).toBe(false);
	});

	test("收件人唯一键与可投递通道", () => {
		expect(announcementRecipientKey({ userId: "u1", email: "a@b.com" })).toBe(
			"user:u1",
		);
		expect(announcementRecipientKey({ email: " A@B.com " })).toBe(
			"email:a@b.com",
		);
		expect(
			resolveAnnouncementRecipientChannels(["in_app", "email"], {
				userId: "u1",
				email: "a@b.com",
			}),
		).toEqual(["in_app", "email"]);
		expect(
			resolveAnnouncementRecipientChannels(["in_app", "email"], {
				userId: "u1",
				email: null,
			}),
		).toEqual(["in_app"]);
		expect(
			resolveAnnouncementRecipientChannels(["in_app", "email"], {
				userId: null,
				email: "external@example.com",
			}),
		).toEqual(["email"]);
	});

	test("可编辑 / 可发送状态与派发后的状态推导", () => {
		expect(isAnnouncementEditable("draft")).toBe(true);
		expect(isAnnouncementEditable("scheduled")).toBe(true);
		expect(isAnnouncementEditable("failed")).toBe(true);
		expect(isAnnouncementEditable("sent")).toBe(false);
		expect(isAnnouncementEditable("sending")).toBe(false);
		expect(isAnnouncementEditable("cancelled")).toBe(false);
		expect(isAnnouncementSendable("sent")).toBe(false);
		expect(isAnnouncementSendable("draft")).toBe(true);

		expect(
			announcementStatusAfterDispatch({
				sent: 1,
				skipped: 0,
				failed: 0,
				pending: 1,
			}),
		).toBe("sending");
		expect(
			announcementStatusAfterDispatch({
				sent: 2,
				skipped: 0,
				failed: 1,
				pending: 0,
			}),
		).toBe("sent");
		expect(
			announcementStatusAfterDispatch({
				sent: 0,
				skipped: 1,
				failed: 0,
				pending: 0,
			}),
		).toBe("sent");
		expect(
			announcementStatusAfterDispatch({
				sent: 0,
				skipped: 0,
				failed: 2,
				pending: 0,
			}),
		).toBe("failed");
	});

	test("邮箱格式校验", () => {
		expect(isValidAnnouncementEmail("user@example.com")).toBe(true);
		expect(isValidAnnouncementEmail("bad@")).toBe(false);
		expect(isValidAnnouncementEmail("")).toBe(false);
	});
});
