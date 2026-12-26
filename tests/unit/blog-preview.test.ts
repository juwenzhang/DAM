import { describe, expect, test } from "@rstest/core";
import type { TocItem } from "#/modules/blog/domain/post";
import { buildPostPreview } from "#/modules/blog/domain/preview";

const toc: TocItem[] = [
	{ id: "section-1", text: "Section 1", level: 2 },
	{ id: "section-2", text: "Section 2", level: 2 },
	{ id: "section-3", text: "Section 3", level: 2 },
];

describe("buildPostPreview", () => {
	test("returns an empty preview for empty HTML", () => {
		expect(buildPostPreview("", toc)).toEqual({
			html: "",
			toc: [],
			truncated: false,
		});
		expect(buildPostPreview("   ", toc)).toEqual({
			html: "",
			toc: [],
			truncated: false,
		});
	});

	test("truncates a single oversized block and closes nested tags", () => {
		const html = `<div><h2 id="section-1">Section 1</h2><p>${"a".repeat(200)}</p></div>`;
		const preview = buildPostPreview(html, toc);

		expect(preview.truncated).toBe(true);
		expect(preview.html.length).toBeLessThan(html.length);
		expect(preview.html.endsWith("</p></div>")).toBe(true);
		expect(preview.html).toContain('<h2 id="section-1">');
		expect(preview.toc).toEqual([toc[0]]);
	});

	test("keeps whole top-level blocks around half of the content", () => {
		const html = [
			'<h2 id="section-1">Section 1</h2>',
			"<p>first paragraph with some words</p>",
			'<h2 id="section-2">Section 2</h2>',
			`<p>${"tail ".repeat(80)}TAIL_END</p>`,
		].join("");
		const preview = buildPostPreview(html, toc);

		expect(preview.truncated).toBe(true);
		expect(preview.html).toContain('id="section-1"');
		expect(preview.html).not.toContain("TAIL_END");
		expect(preview.toc.map((item) => item.id)).toContain("section-1");
		expect(
			preview.toc.every((item) => preview.html.includes(`id="${item.id}"`)),
		).toBe(true);
	});

	test("includes a small next block when it is within the allowed ratio", () => {
		const html = [
			`<p>${"a".repeat(50)}</p>`,
			`<p>${"b".repeat(10)}</p>`,
			`<p>${"c".repeat(90)}</p>`,
		].join("");
		const preview = buildPostPreview(html, toc);

		expect(preview.truncated).toBe(true);
		expect(preview.html).toContain("b".repeat(10));
		expect(preview.html).not.toContain("c".repeat(90));
	});

	test("keeps image-only content untruncated when there is no text to split", () => {
		const html = '<img src="https://example.com/cover.webp" alt="cover">';
		const preview = buildPostPreview(html, toc);

		expect(preview).toEqual({ html, toc, truncated: false });
	});

	test("filters TOC entries by headings visible in the preview", () => {
		const html = [
			'<h2 id="section-1">Section 1</h2>',
			`<p>${"x".repeat(40)}</p>`,
			'<h2 id="section-2">Section 2</h2>',
			`<p>${"y".repeat(40)}</p>`,
			'<h2 id="section-3">Section 3</h2>',
			`<p>${"z".repeat(80)}</p>`,
		].join("");
		const preview = buildPostPreview(html, toc);
		expect(preview.truncated).toBe(true);
		expect(preview.toc.map((item) => item.id)).toContain("section-1");
		expect(preview.toc.map((item) => item.id)).not.toContain("section-3");
	});

	test("handles comments and attributes with > inside tags", () => {
		const html =
			'<p title="a > b">short text</p><p title="x > y">more words here</p>';
		const preview = buildPostPreview(html, toc);
		expect(preview.html).toContain('<p title="a > b">short text</p>');
	});
});
