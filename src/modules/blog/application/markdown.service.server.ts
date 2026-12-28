import type { Actor } from "@dam/contracts/auth/actor";
import type { TocItem } from "@dam/contracts/blog/post";
import { parseMarkdown } from "#/modules/blog/infrastructure/markdown.server";

/** 服务端 Markdown 渲染入口（Web 编辑预览、GitHub README 等共用） */
export async function renderMarkdownForActor(
	content: string,
	_actor: Actor,
): Promise<{ html: string; toc: TocItem[] }> {
	const parsed = await parseMarkdown(content);
	return { html: parsed.html, toc: parsed.toc };
}
