import { describe, expect, test } from "@rstest/core";
import { cn } from "#/lib/utils";

describe("cn", () => {
	test("merges conditional classes and resolves Tailwind conflicts", () => {
		expect(cn("px-2", false && "hidden", "text-sm", "px-4")).toBe(
			"text-sm px-4",
		);
		expect(cn("text-(--ink)", { "font-bold": true, italic: false })).toBe(
			"text-(--ink) font-bold",
		);
		expect(cn(undefined, null, ["block", "mt-2"])).toBe("block mt-2");
	});
});
