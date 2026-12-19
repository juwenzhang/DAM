import matter from "gray-matter";
import type { Element, Root, RootContent } from "hast";
import { toHtml } from "hast-util-to-html";
import rehypePrettyCode from "rehype-pretty-code";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";

export interface ParsedMarkdown {
	frontmatter: Record<string, unknown>;
	html: string;
}

function extractText(node: RootContent | Element | undefined): string {
	if (!node) return "";
	if (node.type === "text") return node.value;
	if (node.type === "element" && Array.isArray(node.children)) {
		return node.children.map((child) => extractText(child)).join("");
	}
	return "";
}

/**
 * 把 ```mermaid 代码块转换为 <div class="mermaid">diagram</div>，
 * 由前端 MarkdownContent 组件动态加载 mermaid 渲染成 SVG。
 * 放在 sanitize 之后：代码文本已被转义为纯文本，且能保留 className。
 */
function rehypeMermaid() {
	return (tree: Root) => {
		const walk = (parent: Root | Element) => {
			if (!Array.isArray(parent.children)) return;
			for (let index = 0; index < parent.children.length; index++) {
				const child = parent.children[index];
				if (child.type !== "element") continue;

				if (child.tagName === "pre") {
					const first = child.children[0];
					if (first && first.type === "element" && first.tagName === "code") {
						const classes = Array.isArray(first.properties?.className)
							? first.properties.className
							: [];
						if (classes.includes("language-mermaid")) {
							const code = extractText(first);
							parent.children[index] = {
								type: "element",
								tagName: "div",
								properties: { className: ["mermaid"] },
								children: [{ type: "text", value: code }],
							} satisfies Element;
							continue;
						}
					}
				}

				walk(child);
			}
		};
		walk(tree);
	};
}

export async function parseMarkdown(source: string): Promise<ParsedMarkdown> {
	const { data, content } = matter(source);

	const processor = unified()
		.use(remarkParse)
		.use(remarkGfm)
		.use(remarkRehype)
		.use(rehypeSanitize)
		.use(rehypeMermaid)
		.use(rehypePrettyCode, { theme: "poimandres" });

	const tree = processor.parse(content);
	const result = await processor.run(tree);

	return { frontmatter: data, html: toHtml(result) };
}
