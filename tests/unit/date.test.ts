import { describe, expect, test } from "@rstest/core";
import {
	formatDateInTimeZone,
	formatLocalDate,
	SITE_TIME_ZONE,
} from "#/lib/date";

describe("date utilities", () => {
	test("formatLocalDate pads month and day using local calendar date", () => {
		expect(formatLocalDate(new Date(2026, 0, 5))).toBe("2026-01-05");
		expect(formatLocalDate(new Date(2026, 11, 31))).toBe("2026-12-31");
		expect(formatLocalDate(new Date(2024, 1, 29))).toBe("2024-02-29");
	});

	test("formatDateInTimeZone converts UTC instants into the target timezone", () => {
		const instant = new Date("2025-12-31T16:30:00.000Z");
		expect(formatDateInTimeZone(instant, "Asia/Shanghai")).toBe("2026-01-01");
		expect(formatDateInTimeZone(instant, "UTC")).toBe("2025-12-31");
		expect(formatDateInTimeZone(instant, "America/New_York")).toBe(
			"2025-12-31",
		);
	});

	test("formatDateInTimeZone defaults to the site timezone", () => {
		expect(SITE_TIME_ZONE).toBe("Asia/Shanghai");
		const justAfterShanghaiMidnight = new Date("2026-01-01T00:00:00+08:00");
		expect(formatDateInTimeZone(justAfterShanghaiMidnight)).toBe("2026-01-01");
	});
});
