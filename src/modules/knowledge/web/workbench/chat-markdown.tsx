import type { Element, Root } from "hast";
import { toHtml } from "hast-util-to-html";
import { useEffect, useState } from "react";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import { MarkdownContent } from "#/components/markdown-content";

/** 给外部链接追加新窗口打开属性（放在 sanitize 之后，避免被清理） */
function rehypeExternalLinks() {
	return (tree: Root) => {
		const walk = (node: Root | Element) => {
			if (!Array.isArray(node.children)) return;
			for (const child of node.children) {
				if (child.type !== "element") continue;
				if (child.tagName === "a") {
					const href = child.properties?.href;
					if (typeof href === "string" && /^https?:\/\//i.test(href)) {
						child.properties = {
							...child.properties,
							target: "_blank",
							rel: ["noopener", "noreferrer"],
						};
					}
				}
				walk(child);
			}
		};
		walk(tree);
	};
}

const chatMarkdownProcessor = unified()
	.use(remarkParse)
	.use(remarkGfm)
	.use(remarkRehype)
	.use(rehypeSanitize)
	.use(rehypeExternalLinks);

async function renderChatMarkdown(content: string): Promise<string> {
	if (!content.trim()) return "";
	const tree = chatMarkdownProcessor.parse(content);
	const result = await chatMarkdownProcessor.run(tree);
	return toHtml(result);
}

/**
 * 对话回答 Markdown 渲染：复用项目 Markdown 管线（GFM + sanitize + 代码复制 / Mermaid）。
 * 流式输出时按内容变化重新渲染，未渲染完成前先用纯文本占位。
 */
export function ChatMarkdown({ content }: { content: string }) {
	const [html, setHtml] = useState("");
	useEffect(() => {
		let cancelled = false;
		const timer = window.setTimeout(() => {
			void (async () => {
				try {
					const rendered = await renderChatMarkdown(content);
					if (!cancelled) setHtml(rendered);
				} catch {
					if (!cancelled) setHtml("");
				}
			})();
		}, 30);
		return () => {
			cancelled = true;
			window.clearTimeout(timer);
		};
	}, [content]);

	if (!html) {
		return (
			<p className="mt-2.5 whitespace-pre-wrap break-words text-sm leading-7 text-(--ink)">
				{content}
			</p>
		);
	}
	return <MarkdownContent html={html} className="chat-md mt-2.5" />;
}
