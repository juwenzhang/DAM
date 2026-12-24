import { HocuspocusProvider, WebSocketStatus } from "@hocuspocus/provider";
import { Collaboration } from "@tiptap/extension-collaboration";
import { CollaborationCaret } from "@tiptap/extension-collaboration-caret";
import { type Editor, EditorContent, useEditor } from "@tiptap/react";
import { Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { IndexeddbPersistence } from "y-indexeddb";
import * as Y from "yjs";
import { createBaseEditorExtensions } from "#/modules/blog/contracts/editor-extensions";

export interface EditorHeading {
	id: string;
	index: number;
	level: number;
	text: string;
}

export type CollabConnectionStatus =
	| "connecting"
	| "connected"
	| "disconnected"
	| "error";

export interface CollabPresenceUser {
	clientId: number;
	name: string;
	color?: string;
}

export interface MarkdownEditorCollabConfig {
	url: string;
	documentName: string;
	initialStateBase64: string;
	token: string | (() => Promise<string>);
	user: { id: string; name: string; color: string };
	loadingLabel?: string;
	onStatusChange?: (status: CollabConnectionStatus) => void;
	onPresenceChange?: (users: CollabPresenceUser[]) => void;
}

interface EditorCoreProps {
	value: string;
	onChange: (markdown: string) => void;
	onHeadingsChange?: (headings: EditorHeading[]) => void;
	placeholder?: string;
}

export interface MarkdownEditorProps extends EditorCoreProps {
	collab?: MarkdownEditorCollabConfig;
}

const COLLAB_COLORS = [
	"#f472b6",
	"#60a5fa",
	"#34d399",
	"#fbbf24",
	"#a78bfa",
	"#fb7185",
	"#22d3ee",
	"#c084fc",
];

export function collabUserColor(seed: string): string {
	let hash = 0;
	for (let index = 0; index < seed.length; index += 1) {
		hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
	}
	return COLLAB_COLORS[hash % COLLAB_COLORS.length] ?? COLLAB_COLORS[0];
}

function collectHeadings(editor: Editor): EditorHeading[] {
	const headings: EditorHeading[] = [];
	editor.state.doc.descendants((node) => {
		if (node.type.name !== "heading") return;
		const level = Number(node.attrs.level);
		if (level < 1 || level > 3) return;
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

function base64ToBytes(value: string): Uint8Array {
	const binary = atob(value);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1) {
		bytes[index] = binary.charCodeAt(index);
	}
	return bytes;
}

async function resolveCollabToken(
	token: string | (() => Promise<string>),
): Promise<string> {
	return typeof token === "function" ? token() : token;
}

const editorClass =
	"prose md-content max-w-none min-h-[65vh] outline-none focus:outline-none";

type BasicMarkdownEditorProps = EditorCoreProps;

function BasicMarkdownEditor({
	value,
	onChange,
	onHeadingsChange,
	placeholder,
}: BasicMarkdownEditorProps) {
	const lastValueRef = useRef(value);
	const onChangeRef = useRef(onChange);
	const onHeadingsChangeRef = useRef(onHeadingsChange);
	onChangeRef.current = onChange;
	onHeadingsChangeRef.current = onHeadingsChange;

	const editor = useEditor({
		immediatelyRender: false,
		extensions: createBaseEditorExtensions({ placeholder }),
		content: value,
		contentType: "markdown",
		editorProps: {
			attributes: {
				class: editorClass,
				spellcheck: "false",
			},
		},
		onCreate: ({ editor: instance }) => {
			onHeadingsChangeRef.current?.(collectHeadings(instance));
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

interface CollabResources {
	ydoc: Y.Doc;
	provider: HocuspocusProvider;
	persistence: IndexeddbPersistence | null;
}

interface CollaborativeEditorInnerProps extends EditorCoreProps {
	collab: MarkdownEditorCollabConfig;
	resources: CollabResources;
	synced: boolean;
}

function CollaborativeEditorInner({
	value,
	onChange,
	onHeadingsChange,
	placeholder,
	collab,
	resources,
	synced,
}: CollaborativeEditorInnerProps) {
	const lastValueRef = useRef(value);
	const onChangeRef = useRef(onChange);
	const onHeadingsChangeRef = useRef(onHeadingsChange);
	onChangeRef.current = onChange;
	onHeadingsChangeRef.current = onHeadingsChange;

	const editor = useEditor({
		immediatelyRender: false,
		extensions: [
			...createBaseEditorExtensions({
				collaborative: true,
				placeholder,
			}),
			Collaboration.configure({
				document: resources.ydoc,
				field: "default",
			}),
			CollaborationCaret.configure({
				provider: resources.provider,
				user: collab.user,
			}),
		],
		editorProps: {
			attributes: {
				class: editorClass,
				spellcheck: "false",
			},
		},
		onUpdate: ({ editor: instance }) => {
			const markdown = instance.getMarkdown();
			lastValueRef.current = markdown;
			onChangeRef.current(markdown);
			onHeadingsChangeRef.current?.(collectHeadings(instance));
		},
	});

	// 连接并完成首次同步后，把 Yjs 文档里的正文同步回父组件（用于保存 / 发布）
	useEffect(() => {
		if (!editor || !synced) return;
		const markdown = editor.getMarkdown();
		lastValueRef.current = markdown;
		onChangeRef.current(markdown);
		onHeadingsChangeRef.current?.(collectHeadings(editor));
	}, [editor, synced]);

	// 导入 Markdown 等外部更新：写回协作文档，会通过 Yjs 同步给其他在线编辑者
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

function CollaborativeMarkdownEditor({
	collab,
	...editorProps
}: MarkdownEditorProps & { collab: MarkdownEditorCollabConfig }) {
	const [resources, setResources] = useState<CollabResources | null>(null);
	const [synced, setSynced] = useState(false);
	const tokenRef = useRef(collab.token);
	tokenRef.current = collab.token;
	const onStatusRef = useRef(collab.onStatusChange);
	onStatusRef.current = collab.onStatusChange;
	const onPresenceRef = useRef(collab.onPresenceChange);
	onPresenceRef.current = collab.onPresenceChange;

	useEffect(() => {
		let disposed = false;
		const ydoc = new Y.Doc();
		if (collab.initialStateBase64) {
			try {
				Y.applyUpdate(ydoc, base64ToBytes(collab.initialStateBase64));
			} catch {
				// 初始快照损坏时仍可用空文档继续，连接后会以服务端状态为准
			}
		}

		let persistence: IndexeddbPersistence | null = null;
		if (typeof indexedDB !== "undefined") {
			try {
				persistence = new IndexeddbPersistence(
					`dam-collab:${collab.documentName}`,
					ydoc,
				);
				void persistence.whenSynced.catch(() => {});
			} catch {
				persistence = null;
			}
		}

		let authFailed = false;
		let lastStatus: CollabConnectionStatus | null = null;
		let lastPresenceKey = "";
		const reportStatus = (status: CollabConnectionStatus) => {
			if (lastStatus === status) return;
			lastStatus = status;
			onStatusRef.current?.(status);
		};
		const provider = new HocuspocusProvider({
			url: collab.url,
			name: collab.documentName,
			document: ydoc,
			token: () => resolveCollabToken(tokenRef.current),
			onStatus: ({ status }) => {
				if (disposed || authFailed) return;
				if (status === WebSocketStatus.Connecting) {
					reportStatus("connecting");
				} else if (status === WebSocketStatus.Disconnected) {
					reportStatus("disconnected");
				}
			},
			onSynced: ({ state }) => {
				if (disposed) return;
				setSynced(state);
				if (state) {
					authFailed = false;
					reportStatus("connected");
				} else {
					reportStatus("connecting");
				}
			},
			onAuthenticationFailed: () => {
				if (disposed) return;
				authFailed = true;
				reportStatus("error");
			},
			onMaxAttemptsFailed: () => {
				if (disposed) return;
				authFailed = true;
				reportStatus("error");
			},
			onClose: () => {
				if (disposed || authFailed) return;
				reportStatus("disconnected");
			},
			onAwarenessUpdate: ({ states }) => {
				if (disposed) return;
				const users: CollabPresenceUser[] = [];
				for (const state of states) {
					const user = state.user as
						| { name?: unknown; color?: unknown }
						| undefined;
					if (!user || typeof user.name !== "string" || !user.name) continue;
					users.push({
						clientId: state.clientId,
						name: user.name,
						color: typeof user.color === "string" ? user.color : undefined,
					});
				}
				// 光标移动会持续触发 awareness 更新；只有在线成员列表变化时才通知父组件，避免整页重渲染
				const presenceKey = users
					.map((user) => `${user.clientId}:${user.name}:${user.color ?? ""}`)
					.join("|");
				if (presenceKey === lastPresenceKey) return;
				lastPresenceKey = presenceKey;
				onPresenceRef.current?.(users);
			},
		});

		setResources({ ydoc, provider, persistence });
		return () => {
			disposed = true;
			setResources(null);
			setSynced(false);
			provider.destroy();
			if (persistence) void persistence.destroy();
			ydoc.destroy();
		};
	}, [collab.url, collab.documentName, collab.initialStateBase64]);

	if (!resources) {
		return (
			<div className="flex min-h-[40vh] items-center justify-center gap-2 text-sm text-(--ink-soft)">
				<Loader2 size={15} className="animate-spin" aria-hidden="true" />
				{collab.loadingLabel}
			</div>
		);
	}

	return (
		<CollaborativeEditorInner
			{...editorProps}
			collab={collab}
			resources={resources}
			synced={synced}
		/>
	);
}

export function MarkdownEditor(props: MarkdownEditorProps) {
	if (props.collab) {
		return <CollaborativeMarkdownEditor {...props} collab={props.collab} />;
	}
	const { collab: _collab, ...editorProps } = props;
	return <BasicMarkdownEditor {...editorProps} />;
}
