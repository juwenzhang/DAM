import type { ReactNode } from "react";

/** 安全渲染简历正文中的轻量 Markdown：**加粗**、`行内代码`、*斜体*，不使用 innerHTML */
export function renderResumeInline(text: string): ReactNode[] {
	const nodes: ReactNode[] = [];
	const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
	let cursor = 0;
	let key = 0;

	for (const match of text.matchAll(pattern)) {
		const index = match.index ?? 0;
		if (index > cursor) {
			nodes.push(text.slice(cursor, index));
		}
		const token = match[0];
		if (token.startsWith("**") && token.endsWith("**")) {
			nodes.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
		} else if (token.startsWith("`") && token.endsWith("`")) {
			nodes.push(<code key={key++}>{token.slice(1, -1)}</code>);
		} else {
			nodes.push(<em key={key++}>{token.slice(1, -1)}</em>);
		}
		cursor = index + token.length;
	}
	if (cursor < text.length) nodes.push(text.slice(cursor));
	return nodes;
}
