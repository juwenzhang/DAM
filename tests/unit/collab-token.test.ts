import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, test } from "@rstest/core";
import {
	getCollabTokenSecret,
	getCollabWsUrl,
	signCollabToken,
	verifyCollabToken,
} from "#/modules/collab/application/collab-token.server";
import {
	COLLAB_TOKEN_TTL_SECONDS,
	collabDocumentName,
	parseCollabDocumentName,
} from "#/modules/collab/contracts/collab";

const originalEnv = {
	COLLAB_TOKEN_SECRET: process.env.COLLAB_TOKEN_SECRET,
	COLLAB_WS_URL: process.env.COLLAB_WS_URL,
};

describe("collab token", () => {
	beforeEach(() => {
		process.env.COLLAB_TOKEN_SECRET = "";
		process.env.COLLAB_WS_URL = "";
	});

	afterEach(() => {
		for (const [key, value] of Object.entries(originalEnv)) {
			if (value === undefined) {
				delete process.env[key];
			} else {
				process.env[key] = value;
			}
		}
	});

	test("document names round-trip only valid slugs", () => {
		expect(collabDocumentName("hello-world")).toBe("post:hello-world");
		expect(parseCollabDocumentName("post:hello-world")).toBe("hello-world");
		expect(parseCollabDocumentName("post:Bad_Slug")).toBeNull();
		expect(parseCollabDocumentName("other:hello")).toBeNull();
	});

	test("env helpers trim values and return null when unset", () => {
		expect(getCollabTokenSecret()).toBeNull();
		expect(getCollabWsUrl()).toBeNull();
		process.env.COLLAB_TOKEN_SECRET = "  secret  ";
		process.env.COLLAB_WS_URL = "https://collab.example.com///";
		expect(getCollabTokenSecret()).toBe("secret");
		expect(getCollabWsUrl()).toBe("https://collab.example.com");
	});

	test("sign requires secret and verify round-trips payload", () => {
		expect(() =>
			signCollabToken({
				slug: "hello-world",
				userId: "user-1",
				login: "alice",
				isOwner: false,
			}),
		).toThrow("COLLAB_TOKEN_SECRET 未配置");

		const now = 1_700_000_000_000;
		const token = signCollabToken(
			{
				slug: "hello-world",
				userId: "user-1",
				login: "alice",
				isOwner: true,
			},
			{ secret: "top-secret", now },
		);
		expect(token.split(".")).toHaveLength(2);
		expect(verifyCollabToken(token, { secret: "top-secret", now })).toEqual({
			slug: "hello-world",
			userId: "user-1",
			login: "alice",
			isOwner: true,
			exp: Math.floor(now / 1000) + COLLAB_TOKEN_TTL_SECONDS,
		});
	});

	test("verify rejects missing secret, malformed, tampered and expired tokens", () => {
		const now = 1_700_000_000_000;
		const token = signCollabToken(
			{
				slug: "hello-world",
				userId: "user-1",
				login: "alice",
				isOwner: false,
			},
			{ secret: "top-secret", now, ttlSeconds: 60 },
		);
		expect(verifyCollabToken(token, { secret: "", now })).toBeNull();
		expect(verifyCollabToken("", { secret: "top-secret", now })).toBeNull();
		expect(
			verifyCollabToken("not-a-token", { secret: "top-secret", now }),
		).toBeNull();
		expect(
			verifyCollabToken(`${token}tampered`, { secret: "top-secret", now }),
		).toBeNull();
		expect(
			verifyCollabToken(token, { secret: "wrong-secret", now }),
		).toBeNull();
		expect(
			verifyCollabToken(token, {
				secret: "top-secret",
				now: now + 61_000,
			}),
		).toBeNull();
	});

	test("verify rejects payloads with missing or invalid fields", () => {
		const secret = "top-secret";
		const malformed = Buffer.from(
			JSON.stringify({ slug: "hello-world", exp: 9_999_999_999 }),
		).toString("base64url");
		const signature = createHmac("sha256", secret)
			.update(malformed)
			.digest("base64url");
		expect(
			verifyCollabToken(`${malformed}.${signature}`, { secret }),
		).toBeNull();
	});
});
