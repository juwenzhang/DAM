import { Editor } from "@tiptap/core";
import { prosemirrorJSONToYDoc } from "@tiptap/y-tiptap";
import * as Y from "yjs";
import { createBaseEditorExtensions } from "#/modules/blog/contracts/editor-extensions";

/** 把文章现有 Markdown 转成 Yjs 初始快照（字段名与 TipTap Collaboration 默认值一致） */
export function markdownToCollabState(markdown: string): Uint8Array {
	const hasContent = Boolean(markdown.trim());
	// TipTap 在无 DOM 环境下解析空字符串会走 HTML 兜底，这里仅用占位文本创建 schema，
	// 空文章直接用空段落 JSON 生成 Yjs 状态。
	const editor = new Editor({
		extensions: createBaseEditorExtensions(),
		content: hasContent ? markdown : "x",
		contentType: "markdown",
	});
	try {
		const json = hasContent
			? editor.getJSON()
			: { type: "doc", content: [{ type: "paragraph" }] };
		const ydoc = prosemirrorJSONToYDoc(editor.schema, json, "default");
		return Y.encodeStateAsUpdate(ydoc);
	} finally {
		editor.destroy();
	}
}
