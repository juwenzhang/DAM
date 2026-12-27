import { describe, expect, test } from "@rstest/core";
import {
	isValidPhotoTakenAt,
	normalizePhotoAccent,
	normalizePhotoLayout,
	normalizePhotoTags,
	normalizePhotoTakenAt,
	PHOTO_SET_MAX_ITEMS,
	photoLocalizedText,
	photoOffsetPx,
	photoTiltDegrees,
	photoYear,
	resolvePhotoSpan,
	splitPhotoTags,
} from "#/modules/photos/domain/photo";

describe("resolvePhotoSpan", () => {
	test("uses manual layout before aspect ratio", () => {
		expect(resolvePhotoSpan(1600, 900, "square")).toBe("square");
		expect(resolvePhotoSpan(800, 1200, "wide")).toBe("wide");
		expect(resolvePhotoSpan(1200, 800, "tall")).toBe("tall");
	});

	test("derives span from aspect ratio in auto mode", () => {
		expect(resolvePhotoSpan(1600, 900, "auto")).toBe("wide");
		expect(resolvePhotoSpan(800, 1200, "auto")).toBe("tall");
		expect(resolvePhotoSpan(1000, 1000, "auto")).toBe("square");
		expect(resolvePhotoSpan(1300, 1000, "auto")).toBe("wide");
		expect(resolvePhotoSpan(780, 1000, "auto")).toBe("tall");
		expect(resolvePhotoSpan(900, 1000, "auto")).toBe("square");
	});

	test("falls back to square when dimensions are missing", () => {
		expect(resolvePhotoSpan(0, 1000, "auto")).toBe("square");
		expect(resolvePhotoSpan(1000, -2, "auto")).toBe("square");
	});
});

describe("photo layout helpers", () => {
	test("caps a photo set at nine photos", () => {
		expect(PHOTO_SET_MAX_ITEMS).toBe(9);
	});

	test("normalizes tags with trim, lowercase dedupe and limits", () => {
		expect(
			normalizePhotoTags([
				" Travel ",
				"travel",
				"",
				42,
				"travel",
				"a".repeat(40),
				"one",
				"two",
				"three",
				"four",
				"five",
				"six",
			]),
		).toEqual([
			"Travel",
			"a".repeat(24),
			"one",
			"two",
			"three",
			"four",
			"five",
			"six",
		]);
		expect(normalizePhotoTags("not-array")).toEqual([]);
		expect(normalizePhotoTags(null)).toEqual([]);
	});

	test("splits tag input on comma, full-width comma and newline", () => {
		expect(splitPhotoTags("旅行, 夜景，海边\n旅行")).toEqual([
			"旅行",
			"夜景",
			"海边",
		]);
	});

	test("normalizes layout and accent values", () => {
		expect(normalizePhotoLayout("wide")).toBe("wide");
		expect(normalizePhotoLayout("weird")).toBe("auto");
		expect(normalizePhotoLayout(undefined)).toBe("auto");
		expect(normalizePhotoAccent("mint")).toBe("mint");
		expect(normalizePhotoAccent("unknown")).toBe("sakura");
	});
});

describe("photo tilt and offset", () => {
	test("stays stable and inside the configured range", () => {
		const ids = ["photo-1", "photo-2", "album-a", "album-b", "0"];
		for (const id of ids) {
			const tilt = photoTiltDegrees(id);
			const offset = photoOffsetPx(id);
			expect(tilt).toBe(photoTiltDegrees(id));
			expect(offset).toBe(photoOffsetPx(id));
			expect(tilt).toBeGreaterThanOrEqual(-2.6);
			expect(tilt).toBeLessThanOrEqual(2.6);
			expect(offset).toBeGreaterThanOrEqual(-5);
			expect(offset).toBeLessThanOrEqual(5);
		}
	});
});

describe("photo date helpers", () => {
	test("accepts year, year-month and full date formats", () => {
		expect(isValidPhotoTakenAt("")).toBe(true);
		expect(isValidPhotoTakenAt("2025")).toBe(true);
		expect(isValidPhotoTakenAt("2025-08")).toBe(true);
		expect(isValidPhotoTakenAt("2025-08-31")).toBe(true);
		expect(isValidPhotoTakenAt("2025-13")).toBe(false);
		expect(isValidPhotoTakenAt("2025-00")).toBe(false);
		expect(isValidPhotoTakenAt("2025-08-32")).toBe(false);
		expect(isValidPhotoTakenAt("2025/08")).toBe(false);
	});

	test("normalizes and extracts year", () => {
		expect(normalizePhotoTakenAt("  2025-08  ")).toBe("2025-08");
		expect(normalizePhotoTakenAt("2025-13")).toBe("");
		expect(normalizePhotoTakenAt(2025)).toBe("");
		expect(photoYear("2025-08-31")).toBe("2025");
		expect(photoYear("")).toBe("");
	});
});

describe("photoLocalizedText", () => {
	test("prefers the current locale with fallback", () => {
		expect(photoLocalizedText("en", "中文", "English")).toBe("English");
		expect(photoLocalizedText("zh", "中文", "English")).toBe("中文");
		expect(photoLocalizedText("en", "中文", "")).toBe("中文");
		expect(photoLocalizedText("zh", "", "English")).toBe("English");
		expect(photoLocalizedText("zh-CN", "中文", "English")).toBe("中文");
	});
});
