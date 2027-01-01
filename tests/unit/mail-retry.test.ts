import { isRetryableResendStatus } from "@dam/server-kit/mail/resend.server";
import { describe, expect, test } from "@rstest/core";

describe("isRetryableResendStatus", () => {
	test("retries network errors, timeouts, rate limits and 5xx", () => {
		expect(isRetryableResendStatus(undefined)).toBe(true);
		expect(isRetryableResendStatus(408)).toBe(true);
		expect(isRetryableResendStatus(429)).toBe(true);
		expect(isRetryableResendStatus(500)).toBe(true);
		expect(isRetryableResendStatus(503)).toBe(true);
	});

	test("does not retry non-retryable 4xx errors", () => {
		expect(isRetryableResendStatus(400)).toBe(false);
		expect(isRetryableResendStatus(401)).toBe(false);
		expect(isRetryableResendStatus(403)).toBe(false);
		expect(isRetryableResendStatus(404)).toBe(false);
		expect(isRetryableResendStatus(422)).toBe(false);
	});
});
