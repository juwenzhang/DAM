import { describe, expect, test } from "@rstest/core";
import { ANONYMOUS_ACTOR } from "#/modules/auth/contracts/actor";
import { renderMarkdownForActor } from "#/modules/blog/application/markdown.service.server";
import { parseMarkdown } from "#/modules/blog/infrastructure/markdown.server";

describe("parseMarkdown", () => {
	test("parses frontmatter and compiles GFM content", async () => {
		const source = `---
title: "示例文章"
date: 2026-01-01
tags:
  - TypeScript
---

# 一级标题

| 列一 | 列二 |
| --- | --- |
| A | B |

~~删除线~~ 和 [链接](https://example.com)
`;
		const parsed = await parseMarkdown(source);

		expect(parsed.frontmatter.title).toBe("示例文章");
		expect(parsed.frontmatter.tags).toEqual(["TypeScript"]);
		expect(parsed.html).toContain("<table>");
		expect(parsed.html).toContain("<del>删除线</del>");
		expect(parsed.html).toContain('href="https://example.com"');
		expect(parsed.html).not.toContain("title: ");
	});

	test("builds TOC for h1/h2/h3, slugged headings, ignores h4 and deduplicates ids", async () => {
		const source = `
# 一级 标题
## Hello World!
### 重复
### 重复
#### 更深标题
## Hello World!
`;
		const parsed = await parseMarkdown(source);

		expect(parsed.toc).toEqual([
			{ id: "一级-标题", text: "一级 标题", level: 1 },
			{ id: "hello-world", text: "Hello World!", level: 2 },
			{ id: "重复", text: "重复", level: 3 },
			{ id: "重复-2", text: "重复", level: 3 },
			{ id: "hello-world-2", text: "Hello World!", level: 2 },
		]);
		expect(parsed.html).toContain('id="一级-标题"');
		expect(parsed.html).not.toContain('id="更深标题"');
		expect(parsed.html).toContain("<h4>更深标题</h4>");
	});

	test("sanitizes dangerous HTML and links", async () => {
		const source = `
<script>alert("xss")</script>

<img src="x" onerror="alert(1)" />

<a href="javascript:alert(1)">bad link</a>

[markdown bad](javascript:alert(2))

Markdown 正文保留

<div onclick="alert(3)">unsafe raw html</div>
`;
		const parsed = await parseMarkdown(source);

		expect(parsed.html).not.toContain("<script");
		expect(parsed.html).not.toContain("onerror");
		expect(parsed.html).not.toContain("onclick");
		expect(parsed.html).not.toContain("javascript:");
		expect(parsed.html).not.toContain("unsafe raw html");
		expect(parsed.html).toContain("Markdown 正文保留");
	});

	test("wraps mermaid code blocks in a renderer container", async () => {
		const source = `\`\`\`mermaid
graph TD
  A --> B
\`\`\``;
		const parsed = await parseMarkdown(source);

		expect(parsed.html).toContain('<div class="mermaid">');
		expect(parsed.html).toContain("graph TD");
		expect(parsed.html).not.toContain('class="language-mermaid"');
	});

	test("highlights regular code blocks with language metadata", async () => {
		const source = `\`\`\`ts
const answer: number = 42;
\`\`\``;
		const parsed = await parseMarkdown(source);

		expect(parsed.html).toContain("<pre");
		expect(parsed.html).toContain('data-language="ts"');
		expect(parsed.html).toContain("answer");
	});

	test("escapes script closing tags inside code blocks", async () => {
		const source = "```html\n</script><script>alert(1)</script>\n```";
		const parsed = await parseMarkdown(source);

		expect(parsed.html).not.toContain("</script><script>");
	});
});

describe("renderMarkdownForActor", () => {
	test("renders sanitized html and TOC through the service entry", async () => {
		const result = await renderMarkdownForActor(
			"## 概述\n\n正文 <b>加粗</b> <script>evil()</script>",
			ANONYMOUS_ACTOR,
		);
		expect(result.toc).toEqual([{ id: "概述", text: "概述", level: 2 }]);
		expect(result.html).toContain("正文");
		expect(result.html).not.toContain("<script");
	});
});
