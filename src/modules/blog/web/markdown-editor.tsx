import { CodeBlockLowlight } from "@tiptap/extension-code-block-lowlight";
import { Image } from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extension-placeholder";
import { TableKit } from "@tiptap/extension-table";
import { Markdown } from "@tiptap/markdown";
import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { common, createLowlight } from "lowlight";
import { useEffect, useRef } from "react";

const lowlight = createLowlight(common);

export interface EditorHeading {
	id: string;
	index: number;
	level: number;
	text: string;
}

export interface MarkdownEditorProps {
	value: string;
	onChange: (markdown: string) => void;
	onHeadingsChange?: (headings: EditorHeading[]) => void;
	placeholder?: string;
}

function collectHeadings(editor: Editor): EditorHeading[] {
	const headings: EditorHeading[] = [];
	editor.state.doc.descendants((node) => {
		if (node.type.name !== "heading") return;
		const level = Number(node.attrs.level);
		if (level !== 2 && level !== 3) return;
		const text = node.textContent.trim() || "Untitled";
		const index = headings.length;
		headings.push({
			id: `editor-heading-${index}`,
			index,
			level,
			text,
		});
	});
	return headings;
}

export function MarkdownEditor({
	value,
	onChange,
	onHeadingsChange,
	placeholder,
}: MarkdownEditorProps) {
	const lastValueRef = useRef(value);
	const onChangeRef = useRef(onChange);
	const onHeadingsChangeRef = useRef(onHeadingsChange);
	onChangeRef.current = onChange;
	onHeadingsChangeRef.current = onHeadingsChange;

	const editor = useEditor({
		immediatelyRender: false,
		extensions: [
			StarterKit.configure({
				codeBlock: false,
				link: {
					openOnClick: false,
					autolink: true,
				},
			}),
			CodeBlockLowlight.configure({ lowlight }),
			Markdown,
			TableKit,
			Image.configure({ inline: false }),
			Placeholder.configure({
				placeholder: placeholder ?? "",
				emptyEditorClass: "is-editor-empty",
			}),
		],
		content: value,
		contentType: "markdown",
		editorProps: {
			attributes: {
				class:
					"prose md-content max-w-none min-h-[65vh] outline-none focus:outline-none",
				spellcheck: "false",
			},
		},
		onCreate: ({ editor: instance }) => {
			const headings = collectHeadings(instance);
			onHeadingsChangeRef.current?.(headings);
		},
		onUpdate: ({ editor: instance }) => {
			const markdown = instance.getMarkdown();
			lastValueRef.current = markdown;
			onChangeRef.current(markdown);
			onHeadingsChangeRef.current?.(collectHeadings(instance));
		},
	});

	useEffect(() => {
		if (!editor) return;
		if (value === lastValueRef.current) return;
		lastValueRef.current = value;
		editor.commands.setContent(value, {
			contentType: "markdown",
			emitUpdate: false,
		});
		onHeadingsChangeRef.current?.(collectHeadings(editor));
	}, [editor, value]);

	return (
		<div className="dam-editor">
			<EditorContent editor={editor} />
		</div>
	);
}
