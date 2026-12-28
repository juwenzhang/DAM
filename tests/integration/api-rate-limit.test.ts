import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("#/modules/auth/infrastructure/session.server", () => ({
	SESSION_COOKIE_NAME: "dam_session",
}));

rstest.mock("@dam/server-kit/cache/redis.server", () => ({
	consumeRateLimitBucket: rstest.fn(),
}));

import { consumeRateLimitBucket } from "@dam/server-kit/cache/redis.server";
import { enforceApiRateLimit } from "@dam/server-kit/http/api-rate-limit.server";
import { readJson } from "../helpers/api-v1-route";

const consumeRateLimitBucketMock = rstest.mocked(consumeRateLimitBucket);

let counter = 0;
function uniqueRequest(options: {
	method?: string;
	url?: string;
	headers?: Record<string, string>;
}) {
	counter += 1;
	const headers: Record<string, string> = {
		"x-forwarded-for": `10.0.0.${counter}`,
		"user-agent": `test-agent-${counter}`,
		...options.headers,
	};
	return new Request(options.url ?? "https://dam.test/api/v1/posts", {
		method: options.method ?? "GET",
		headers,
	});
}

function allowedCall() {
	consumeRateLimitBucketMock.mockResolvedValue({
		allowed: true,
		count: 1,
		resetSeconds: 60,
	});
}

describe("api rate limiting", () => {
	beforeEach(() => {
		allowedCall();
	});

	test("allows requests when every bucket has capacity", async () => {
		const response = await enforceApiRateLimit(uniqueRequest({}));
		expect(response).toBeNull();
		expect(consumeRateLimitBucketMock).toHaveBeenCalledTimes(3);
		expect(consumeRateLimitBucketMock).toHaveBeenCalledWith(
			expect.stringMatching(/^api:rl:ip:/),
			1,
			900,
			60,
		);
		expect(consumeRateLimitBucketMock).toHaveBeenCalledWith(
			expect.stringMatching(/^api:rl:ip-device:/),
			1,
			300,
			60,
		);
		expect(consumeRateLimitBucketMock).toHaveBeenCalledWith(
			expect.stringMatching(/^api:rl:anon:/),
			1,
			40,
			60,
		);
	});

	test("returns 429 with Retry-After and rate limit headers when IP guard is exceeded", async () => {
		consumeRateLimitBucketMock.mockResolvedValueOnce({
			allowed: false,
			count: 900,
			resetSeconds: 12.4,
		});

		const response = await enforceApiRateLimit(uniqueRequest({}));
		expect(response?.status).toBe(429);
		expect(response?.headers.get("Retry-After")).toBe("13");
		expect(response?.headers.get("X-RateLimit-Limit")).toBe("900");
		expect(response?.headers.get("X-RateLimit-Remaining")).toBe("0");
		expect(response?.headers.get("X-RateLimit-Reset")).toBe("13");
		if (response) {
			expect((await readJson(response)).error).toMatchObject({
				code: "rate_limited",
				details: {
					scope: "ip",
					limit: 900,
					retryAfterSeconds: 13,
				},
			});
		}
	});

	test("uses API key buckets with write cost and ignores session cookie", async () => {
		const request = uniqueRequest({
			method: "POST",
			url: "https://dam.test/api/v1/posts",
			headers: {
				authorization: "Bearer dam_key_test_key",
				cookie: "dam_session=session-token",
			},
		});
		await enforceApiRateLimit(request);
		const calls = consumeRateLimitBucketMock.mock.calls.map((call) => call[0]);
		expect(calls).toHaveLength(3);
		expect(calls[2]).toMatch(/^api:rl:key:/);
		expect(consumeRateLimitBucketMock).toHaveBeenLastCalledWith(
			expect.stringMatching(/^api:rl:key:/),
			3,
			120,
			60,
		);
	});

	test("applies higher write weight to media uploads", async () => {
		await enforceApiRateLimit(
			uniqueRequest({
				method: "POST",
				url: "https://dam.test/api/v1/media",
			}),
		);
		expect(consumeRateLimitBucketMock).toHaveBeenLastCalledWith(
			expect.stringMatching(/^api:rl:anon:/),
			10,
			40,
			60,
		);
	});

	test("uses session buckets when a session cookie is present", async () => {
		await enforceApiRateLimit(
			uniqueRequest({
				method: "PATCH",
				headers: { cookie: "foo=1; dam_session=session-token; bar=2" },
			}),
		);
		expect(consumeRateLimitBucketMock).toHaveBeenLastCalledWith(
			expect.stringMatching(/^api:rl:session:/),
			3,
			120,
			60,
		);
	});

	test("reports api-key scope when API key bucket is exhausted", async () => {
		consumeRateLimitBucketMock
			.mockResolvedValueOnce({ allowed: true, count: 1, resetSeconds: 60 })
			.mockResolvedValueOnce({ allowed: true, count: 1, resetSeconds: 60 })
			.mockResolvedValueOnce({
				allowed: false,
				count: 120,
				resetSeconds: 5,
			});

		const response = await enforceApiRateLimit(
			uniqueRequest({ headers: { "x-api-key": "dam_key_test_key" } }),
		);
		expect(response?.status).toBe(429);
		if (response) {
			expect(await readJson(response)).toMatchObject({
				error: { details: { scope: "api-key", limit: 120 } },
			});
		}
	});

	test("falls back to in-memory buckets when Redis is unavailable", async () => {
		consumeRateLimitBucketMock.mockResolvedValue(null);
		const headers = {
			"x-forwarded-for": "10.9.9.9",
			"user-agent": "fallback-agent",
		};
		const url = "https://dam.test/api/v1/me";
		for (let index = 0; index < 40; index += 1) {
			const response = await enforceApiRateLimit(new Request(url, { headers }));
			expect(response).toBeNull();
		}
		const blocked = await enforceApiRateLimit(new Request(url, { headers }));
		expect(blocked?.status).toBe(429);
		if (blocked) {
			expect(await readJson(blocked)).toMatchObject({
				error: { details: { scope: "anonymous", limit: 40 } },
			});
		}
	});
});
