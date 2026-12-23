import type { TocItem } from "#/modules/blog/domain/post";

const VOID_HTML_TAGS = new Set([
	"area",
	"base",
	"br",
	"col",
	"embed",
	"hr",
	"img",
	"input",
	"link",
	"meta",
	"param",
	"source",
	"track",
	"wbr",
]);

const TAG_PATTERN = /<(\/?)([a-zA-Z][\w:-]*)\b[^>]*>/g;
const HTML_TOKEN_PATTERN = /<!--[\s\S]*?-->|<\/?[a-zA-Z][\w:-]*\b[^>]*>|[^<]+/g;
const HTML_TEXT_UNIT_PATTERN = /&(?:#\d+|#x[\da-f]+|[a-z][a-z\d]+);|[\s\S]/giu;

interface HtmlBlock {
	html: string;
	weight: number;
}

/**
 * 把 sanitize 之后的文章 HTML 按顶层块级元素切分。
 * 只做块边界切分，保证返回给访客的预览 HTML 结构完整、不会从标签中间截断。
 */
function splitTopLevelBlocks(html: string): string[] {
	const blocks: string[] = [];
	let index = 0;

	while (index < html.length) {
		if (html[index] !== "<") {
			const nextTag = html.indexOf("<", index);
			const text = html.slice(index, nextTag === -1 ? html.length : nextTag);
			if (text.trim()) blocks.push(text);
			index = nextTag === -1 ? html.length : nextTag;
			continue;
		}

		if (html.startsWith("<!--", index)) {
			const commentEnd = html.indexOf("-->", index + 4);
			const blockEnd = commentEnd === -1 ? html.length : commentEnd + 3;
			blocks.push(html.slice(index, blockEnd));
			index = blockEnd;
			continue;
		}

		const startMatch = /^<([a-zA-Z][\w:-]*)\b[^>]*>/.exec(html.slice(index));
		if (!startMatch) {
			blocks.push(html[index]);
			index += 1;
			continue;
		}

		const tagName = startMatch[1].toLowerCase();
		const openTag = startMatch[0];
		if (openTag.endsWith("/>") || VOID_HTML_TAGS.has(tagName)) {
			blocks.push(openTag);
			index += openTag.length;
			continue;
		}

		let depth = 1;
		let blockEnd = html.length;
		TAG_PATTERN.lastIndex = index + openTag.length;
		let match: RegExpExecArray | null = TAG_PATTERN.exec(html);
		while (match !== null) {
			const closing = match[1] === "/";
			const name = match[2].toLowerCase();
			const selfClosing = match[0].endsWith("/>") || VOID_HTML_TAGS.has(name);
			if (name === tagName && !selfClosing) {
				depth += closing ? -1 : 1;
				if (depth === 0) {
					blockEnd = TAG_PATTERN.lastIndex;
					break;
				}
			}
			match = TAG_PATTERN.exec(html);
		}

		blocks.push(html.slice(index, blockEnd));
		index = blockEnd;
	}

	return blocks;
}

function visibleTextWeight(html: string): number {
	const text = html
		.replace(/<[^>]*>/g, " ")
		.replace(/&(?:#\d+|#x[\da-f]+|\w+);/gi, "x")
		.replace(/\s+/g, " ")
		.trim();
	return Array.from(text).length;
}

function measureBlock(html: string): HtmlBlock {
	const imageCount = (html.match(/<img\b/gi) ?? []).length;
	const weight = Math.max(1, visibleTextWeight(html) + imageCount * 80);
	return { html, weight };
}

function getTagName(token: string): string {
	const match = /^<\/?\s*([a-zA-Z][\w:-]*)/.exec(token);
	return match?.[1]?.toLowerCase() ?? "";
}

/**
 * 在文本字符预算内截断单个 HTML 块，并自动补齐未闭合标签，
 * 用于内容块过大、仅按块边界无法接近 50% 的场景。
 */
function truncateHtmlBlock(html: string, maxTextUnits: number): string {
	if (maxTextUnits <= 0) return "";
	const output: string[] = [];
	const openTags: string[] = [];
	let consumed = 0;
	let truncated = false;

	HTML_TOKEN_PATTERN.lastIndex = 0;
	let token = HTML_TOKEN_PATTERN.exec(html);
	while (token !== null) {
		const value = token[0];
		if (value.startsWith("<")) {
			output.push(value);
			if (value.startsWith("<!--") || value.startsWith("<![CDATA[")) {
				// comment / CDATA 不参与标签栈
			} else {
				const closing = value.startsWith("</");
				const selfClosing =
					value.endsWith("/>") || VOID_HTML_TAGS.has(getTagName(value));
				const tagName = getTagName(value);
				if (closing) {
					const stackIndex = openTags.lastIndexOf(tagName);
					if (stackIndex !== -1) openTags.splice(stackIndex, 1);
				} else if (!selfClosing && tagName) {
					openTags.push(tagName);
				}
			}
		} else {
			HTML_TEXT_UNIT_PATTERN.lastIndex = 0;
			let unit = HTML_TEXT_UNIT_PATTERN.exec(value);
			while (unit !== null) {
				if (consumed >= maxTextUnits) {
					truncated = true;
					break;
				}
				output.push(unit[0]);
				consumed += 1;
				unit = HTML_TEXT_UNIT_PATTERN.exec(value);
			}
			if (truncated) break;
		}
		token = HTML_TOKEN_PATTERN.exec(html);
	}

	if (!truncated) return html;
	for (let index = openTags.length - 1; index >= 0; index -= 1) {
		output.push(`</${openTags[index]}>`);
	}
	return output.join("");
}

export interface PostPreview {
	html: string;
	toc: TocItem[];
	truncated: boolean;
}

/**
 * 未登录访客预览：保留原文约前一半内容。
 * - 优先按顶层内容块边界截取；
 * - 如果下一个内容块会让可见比例明显超过一半，则在块内按字符预算截断并补齐标签；
 * - 只返回预览 HTML 与可见部分的目录，完整正文不会下发给未登录用户。
 */
export function buildPostPreview(html: string, toc: TocItem[]): PostPreview {
	const rawBlocks = splitTopLevelBlocks(html).filter(
		(block) => block.trim().length > 0,
	);
	const blocks = rawBlocks.map(measureBlock);
	if (blocks.length === 0) {
		return { html: "", toc: [], truncated: false };
	}

	const totalWeight = blocks.reduce((sum, block) => sum + block.weight, 0);
	const targetWeight = totalWeight / 2;

	if (blocks.length === 1) {
		const only = blocks[0];
		const previewHtml = truncateHtmlBlock(
			only.html,
			Math.max(1, Math.ceil(targetWeight)),
		);
		if (!previewHtml || previewHtml === only.html) {
			return { html: only.html, toc, truncated: false };
		}
		return finalizePreview(previewHtml, only.html, toc);
	}

	let fullCount = 0;
	let accumulated = 0;
	while (
		fullCount < blocks.length &&
		accumulated + blocks[fullCount].weight <= targetWeight
	) {
		accumulated += blocks[fullCount].weight;
		fullCount += 1;
	}

	let previewHtml = blocks
		.slice(0, fullCount)
		.map((block) => block.html)
		.join("");

	if (fullCount >= blocks.length) {
		return { html: previewHtml, toc, truncated: false };
	}

	const nextBlock = blocks[fullCount];
	const nextCumulative = accumulated + nextBlock.weight;
	const nextRatio = nextCumulative / totalWeight;

	// 下一个完整内容块只比一半略多时，直接保留完整块，阅读体验更自然
	if (nextRatio <= 0.62) {
		previewHtml += nextBlock.html;
		fullCount += 1;
		if (fullCount >= blocks.length) {
			return { html: previewHtml, toc, truncated: false };
		}
	} else {
		const remainingUnits = Math.max(1, Math.ceil(targetWeight - accumulated));
		const partial = truncateHtmlBlock(nextBlock.html, remainingUnits);
		if (partial) {
			previewHtml += partial;
		} else if (!previewHtml) {
			previewHtml = nextBlock.html;
		}
	}

	return finalizePreview(previewHtml, html, toc);
}

function finalizePreview(
	previewHtml: string,
	fullHtml: string,
	toc: TocItem[],
): PostPreview {
	if (!previewHtml || previewHtml === fullHtml) {
		return { html: fullHtml, toc, truncated: false };
	}
	const visibleIds = new Set(
		Array.from(previewHtml.matchAll(/\bid="([^"]+)"/g), (match) => match[1]),
	);
	return {
		html: previewHtml,
		toc: toc.filter((item) => visibleIds.has(item.id)),
		truncated: true,
	};
}
