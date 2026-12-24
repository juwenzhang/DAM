import type { Extensions } from "@tiptap/core";
import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Image } from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import StarterKit from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";

const lowlight = createLowlight(common);

export interface BaseEditorExtensionOptions {
	collaborative?: boolean;
	placeholder?: string;
}

/**
 * 编辑器共享扩展：浏览器编辑器与服务端 Markdown → Yjs 初始快照共用同一套 schema，
 * 避免两端节点 / mark 定义不一致导致协作文档同步异常。
 */
export function createBaseEditorExtensions(
	options: BaseEditorExtensionOptions = {},
): Extensions {
	const extensions: Extensions = [
		StarterKit.configure({
			codeBlock: false,
			undoRedo: options.collaborative ? false : undefined,
			link: {
				openOnClick: false,
				autolink: true,
			},
		}),
		CodeBlockLowlight.configure({ lowlight }),
		Markdown,
		TableKit,
		Image.configure({ inline: false }),
	];
	if (options.placeholder) {
		extensions.push(
			Placeholder.configure({
				placeholder: options.placeholder,
				emptyEditorClass: "is-editor-empty",
			}),
		);
	}
	return extensions;
}
