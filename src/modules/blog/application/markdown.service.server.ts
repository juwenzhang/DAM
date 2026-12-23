import type { Actor } from "#/modules/auth/contracts/actor";
import type { TocItem } from "#/modules/blog/contracts/post";
import { parseMarkdown } from "#/modules/blog/infrastructure/markdown.server";

/** 服务端 Markdown 渲染入口（Web 编辑预览、GitHub README 等共用） */
export async function renderMarkdownForActor(
	content: string,
	_actor: Actor,
): Promise<{ html: string; toc: TocItem[] }> {
	const parsed = await parseMarkdown(content);
	return { html: parsed.html, toc: parsed.toc };
}
