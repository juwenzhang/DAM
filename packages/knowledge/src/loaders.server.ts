import type { KnowledgeDocumentKind } from "@dam/contracts/knowledge/knowledge";
import type {
	KnowledgeBlock,
	KnowledgeBlockType,
} from "@dam/domain/knowledge/blocks";
import { Readability } from "@mozilla/readability";
import { parseHTML } from "linkedom";
import mammoth from "mammoth";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { extractText, getDocumentProxy } from "unpdf";

interface MdNode {
	type?: string;
	value?: string;
	depth?: number;
	lang?: string | null;
	url?: string;
	alt?: string | null;
	title?: string | null;
	children?: MdNode[];
}

const EXTENSION_KIND: Record<string, KnowledgeDocumentKind> = {
	md: "markdown",
	markdown: "markdown",
	txt: "txt",
	text: "txt",
	html: "html",
	htm: "html",
	pdf: "pdf",
	docx: "docx",
};

const MIME_KIND: Record<string, KnowledgeDocumentKind> = {
	"text/markdown": "markdown",
	"text/x-markdown": "markdown",
	"text/plain": "txt",
	"text/html": "html",
	"application/xhtml+xml": "html",
	"application/pdf": "pdf",
	"application/vnd.openxmlformats-officedocument.wordprocessingml.document":
		"docx",
};

export function detectKnowledgeDocumentKind(
	fileName: string,
	mimeType?: string | null,
): KnowledgeDocumentKind | null {
	const normalizedMime = mimeType?.split(";")[0]?.trim().toLowerCase() ?? "";
	if (normalizedMime && MIME_KIND[normalizedMime]) {
		return MIME_KIND[normalizedMime] ?? null;
	}
	const extension = fileName.includes(".")
		? (fileName.split(".").pop()?.toLowerCase() ?? "")
		: "";
	return EXTENSION_KIND[extension] ?? null;
}

function inlineText(node: MdNode): string {
	if (!node) return "";
	switch (node.type) {
		case "text":
		case "inlineCode":
			return node.value ?? "";
		case "link":
			return `${node.children ? node.children.map(inlineText).join("") : ""}（${node.url ?? ""}）`;
		case "image":
			return `[图片：${node.alt || node.title || "无描述"}（${node.url ?? ""}）]`;
		case "break":
			return "\n";
		default:
			return (node.children ?? []).map(inlineText).join("");
	}
}

function stripFrontmatter(markdown: string): string {
	const normalized = markdown.replace(/\r\n?/g, "\n");
	if (!normalized.startsWith("---\n")) return normalized;
	const end = normalized.indexOf("\n---", 4);
	if (end === -1) return normalized;
	return normalized.slice(end + 4).replace(/^\n+/, "");
}

function mdTableToText(node: MdNode): string {
	const rows = (node.children ?? []).filter(
		(child) => child.type === "tableRow",
	);
	const lines = rows.map((row) =>
		(row.children ?? [])
			.map((cell) => inlineText(cell).replace(/\|/g, "\\|").trim())
			.join(" | "),
	);
	if (lines.length === 0) return "";
	const header = lines[0] ?? "";
	const divider = `| ${(rows[0]?.children ?? []).map(() => "---").join(" | ")} |`;
	const body = lines.slice(1).map((line) => `| ${line} |`);
	return [`| ${header} |`, divider, ...body].join("\n");
}

function mdastToBlocks(root: MdNode): KnowledgeBlock[] {
	const blocks: KnowledgeBlock[] = [];
	const push = (
		type: KnowledgeBlockType,
		text: string,
		extra?: Partial<KnowledgeBlock>,
	) => {
		const trimmed = text.trim();
		if (trimmed) blocks.push({ type, text: trimmed, ...extra });
	};
	for (const node of root.children ?? []) {
		switch (node.type) {
			case "heading":
				push("heading", inlineText(node), { level: node.depth ?? 1 });
				break;
			case "paragraph": {
				const images = (node.children ?? []).filter(
					(child) => child.type === "image",
				);
				const text = inlineText(node);
				if (
					images.length > 0 &&
					node.children?.every((child) => child.type === "image")
				) {
					for (const image of images) {
						push(
							"image",
							`[图片：${image.alt || image.title || "无描述"}（${image.url ?? ""}）]`,
							{
								meta: image.url ? { url: image.url } : undefined,
							},
						);
					}
				} else {
					push("paragraph", text);
				}
				break;
			}
			case "code":
				push("code", node.value ?? "", {
					meta: node.lang ? { language: String(node.lang) } : undefined,
				});
				break;
			case "list": {
				const items = (node.children ?? []).map((item) => {
					const text = (item.children ?? []).map(inlineText).join(" ").trim();
					return text ? `- ${text}` : "";
				});
				push("list", items.filter(Boolean).join("\n"));
				break;
			}
			case "table":
				push("table", mdTableToText(node));
				break;
			case "blockquote": {
				const text = (node.children ?? [])
					.map((child) => inlineText(child))
					.join("\n")
					.trim();
				push("quote", text);
				break;
			}
			case "html": {
				const stripped = (node.value ?? "").replace(/<[^>]+>/g, " ").trim();
				if (stripped) push("paragraph", stripped);
				break;
			}
			default:
				break;
		}
	}
	return blocks;
}

export function loadMarkdownBlocks(markdown: string): KnowledgeBlock[] {
	const source = stripFrontmatter(markdown);
	if (!source.trim()) return [];
	const tree = unified()
		.use(remarkParse)
		.use(remarkGfm)
		.parse(source) as unknown as MdNode;
	return mdastToBlocks(tree);
}

export function loadTextBlocks(text: string): KnowledgeBlock[] {
	const normalized = text.replace(/\r\n?/g, "\n").trim();
	if (!normalized) return [];
	const paragraphs = normalized
		.split(/\n{2,}/)
		.map((part) => part.trim())
		.filter(Boolean);
	const blocks: KnowledgeBlock[] = paragraphs.map((paragraph) => ({
		type: "paragraph",
		text: paragraph,
	}));
	return blocks;
}

interface HtmlElementLike {
	tagName?: string;
	localName?: string;
	textContent?: string | null;
	getAttribute?: (name: string) => string | null;
	querySelectorAll?: (selector: string) => ArrayLike<HtmlElementLike>;
	children?: ArrayLike<HtmlElementLike>;
}

function htmlTablesToText(table: HtmlElementLike): string {
	const rows = table.querySelectorAll
		? Array.from(table.querySelectorAll("tr"))
		: [];
	const lines = rows.map((row) => {
		const cells = row.querySelectorAll
			? Array.from(row.querySelectorAll("th,td"))
			: [];
		return cells
			.map((cell) => (cell.textContent ?? "").replace(/\s+/g, " ").trim())
			.join(" | ");
	});
	if (lines.length === 0) return "";
	const header = lines[0] ?? "";
	const firstRowCells = rows[0]?.querySelectorAll?.("th,td");
	const divider = `| ${firstRowCells?.length ? "--- |" : ""}`;
	return [
		`| ${header} |`,
		divider,
		...lines.slice(1).map((line) => `| ${line} |`),
	].join("\n");
}

function htmlDocumentToBlocks(html: string): KnowledgeBlock[] {
	if (!html.trim()) return [];
	const { document } = parseHTML(html);
	const body = document.body as unknown as HtmlElementLike | null;
	if (!body?.querySelectorAll) return [];
	const blocks: KnowledgeBlock[] = [];
	const selector = "h1,h2,h3,h4,h5,h6,p,li,pre,blockquote,table,img";
	const elements = Array.from(body.querySelectorAll(selector));
	for (const element of elements) {
		const tag = (element.localName ?? element.tagName ?? "").toLowerCase();
		if (tag === "table") {
			const tableText = htmlTablesToText(element);
			if (tableText) blocks.push({ type: "table", text: tableText });
			continue;
		}
		if (tag === "img") {
			const alt = element.getAttribute?.("alt")?.trim() || "无描述";
			const src = element.getAttribute?.("src")?.trim() || "";
			blocks.push({
				type: "image",
				text: `[图片：${alt}${src ? `（${src}）` : ""}]`,
				meta: src ? { url: src } : undefined,
			});
			continue;
		}
		// 跳过嵌套在列表项/引用里的重复段落
		const parentTag =
			(
				element as HtmlElementLike & { parentElement?: HtmlElementLike | null }
			).parentElement?.tagName?.toLowerCase() ?? "";
		if (
			(tag === "p" || tag === "img") &&
			["li", "td", "th", "blockquote"].includes(parentTag)
		) {
			continue;
		}
		const text = (element.textContent ?? "").replace(/\s+/g, " ").trim();
		if (!text) continue;
		if (tag.startsWith("h")) {
			blocks.push({ type: "heading", text, level: Number(tag.slice(1)) || 1 });
		} else if (tag === "pre") {
			blocks.push({ type: "code", text: element.textContent ?? "" });
		} else if (tag === "li") {
			blocks.push({ type: "list", text: `- ${text}` });
		} else if (tag === "blockquote") {
			blocks.push({ type: "quote", text });
		} else {
			blocks.push({ type: "paragraph", text });
		}
	}
	return blocks;
}

export function loadHtmlBlocks(html: string): KnowledgeBlock[] {
	const { document } = parseHTML(html);
	let extractedHtml: string | null = null;
	try {
		const readability = new Readability(document as unknown as Document);
		const article = readability.parse();
		extractedHtml = article?.content ?? null;
	} catch {
		extractedHtml = null;
	}
	const blocks = htmlDocumentToBlocks(extractedHtml ?? html);
	if (blocks.length > 0) return blocks;
	const fallbackText = (document.body?.textContent ?? "").trim();
	return loadTextBlocks(fallbackText);
}

export async function loadPdfBlocks(
	data: Uint8Array,
): Promise<KnowledgeBlock[]> {
	const pdf = await getDocumentProxy(data);
	const result = await extractText(pdf, { mergePages: false });
	const pages = Array.isArray(result.text) ? result.text : [result.text];
	const blocks: KnowledgeBlock[] = [];
	pages.forEach((pageText, index) => {
		const paragraphs = pageText
			.replace(/\r\n?/g, "\n")
			.split(/\n{2,}/)
			.map((part) => part.replace(/\s+/g, " ").trim())
			.filter(Boolean);
		for (const paragraph of paragraphs) {
			blocks.push({
				type: "paragraph",
				text: paragraph,
				meta: { page: String(index + 1) },
			});
		}
	});
	if (blocks.length === 0) {
		throw new Error("PDF 中没有可提取的文本，可能是扫描件或图片型 PDF");
	}
	return blocks;
}

export async function loadDocxBlocks(
	data: Uint8Array,
): Promise<KnowledgeBlock[]> {
	const result = await mammoth.extractRawText({ buffer: Buffer.from(data) });
	return loadTextBlocks(result.value ?? "");
}

export async function loadKnowledgeDocumentBlocks(
	kind: KnowledgeDocumentKind,
	data: Uint8Array,
): Promise<KnowledgeBlock[]> {
	const buffer = Buffer.from(data);
	switch (kind) {
		case "markdown":
			return loadMarkdownBlocks(buffer.toString("utf8"));
		case "txt":
			return loadTextBlocks(buffer.toString("utf8"));
		case "html":
			return loadHtmlBlocks(buffer.toString("utf8"));
		case "pdf":
			return loadPdfBlocks(data);
		case "docx":
			return loadDocxBlocks(data);
		default:
			throw new Error(`不支持的文档类型：${kind}`);
	}
}
