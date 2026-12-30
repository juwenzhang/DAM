import type {
	KnowledgeCitation,
	KnowledgeRetrievalMode,
	KnowledgeScope,
	RagAnswerStreamEvent,
	RagConversationSummary,
	RagMessageView,
	RagWorkspaceSummary,
} from "@dam/contracts/knowledge/knowledge";
import {
	AlertCircle,
	BookOpen,
	Loader2,
	MessageSquare,
	Plus,
	Send,
	Square,
	Trash2,
} from "lucide-react";
import {
	type FormEvent,
	type KeyboardEvent,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";
import { useM } from "#/lib/locale";
import {
	deleteConversationFn,
	getConversationFn,
	listConversationsFn,
} from "../functions";
import { ChatMarkdown } from "./chat-markdown";
import {
	errorMessage,
	wbCardClass,
	wbGhostButtonClass,
	wbInputClass,
	wbPrimaryButtonClass,
} from "./shared";

interface DisplayMessage {
	id: string;
	role: "user" | "assistant";
	content: string;
	citations: KnowledgeCitation[];
	retrievalMode: KnowledgeRetrievalMode;
	chatUsed: boolean;
	latencyMs: number;
	streaming: boolean;
}

function fromMessageView(view: RagMessageView): DisplayMessage {
	return {
		id: view.id,
		role: view.role,
		content: view.content,
		citations: view.citations,
		retrievalMode: view.retrievalMode,
		chatUsed: view.chatUsed,
		latencyMs: view.latencyMs,
		streaming: false,
	};
}

export function ChatPanel({
	workspace,
	onOpenConfig,
}: {
	workspace: RagWorkspaceSummary;
	onOpenConfig: () => void;
}) {
	const m = useM();
	const [conversations, setConversations] = useState<RagConversationSummary[]>(
		[],
	);
	const [activeConversationId, setActiveConversationId] = useState<
		string | null
	>(null);
	const [messages, setMessages] = useState<DisplayMessage[]>([]);
	const [loadingConversation, setLoadingConversation] = useState(false);
	const [input, setInput] = useState("");
	const [scope, setScope] = useState<KnowledgeScope>("all");
	const [streaming, setStreaming] = useState(false);
	const [streamError, setStreamError] = useState<string | null>(null);
	const abortRef = useRef<AbortController | null>(null);
	const messagesRef = useRef<HTMLDivElement | null>(null);

	const loadConversations = useCallback(async () => {
		try {
			const list = await listConversationsFn({
				data: { workspaceId: workspace.id },
			});
			setConversations(list);
		} catch {
			// 会话列表刷新失败不影响当前对话
		}
	}, [workspace.id]);

	useEffect(() => {
		void loadConversations();
	}, [loadConversations]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: 消息流式增长时需要滚动到底部
	useEffect(() => {
		const container = messagesRef.current;
		if (!container) return;
		container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
	}, [messages]);

	const openConversation = async (conversationId: string) => {
		if (streaming || conversationId === activeConversationId) return;
		setStreamError(null);
		setActiveConversationId(conversationId);
		setLoadingConversation(true);
		try {
			const detail = await getConversationFn({
				data: { conversationId },
			});
			if (detail) {
				setMessages(detail.messages.map(fromMessageView));
			} else {
				setMessages([]);
			}
		} catch (error) {
			setStreamError(errorMessage(error, m.rag_wb_chat_error_generic()));
			setMessages([]);
		} finally {
			setLoadingConversation(false);
		}
	};

	const startNewConversation = () => {
		if (streaming) return;
		setActiveConversationId(null);
		setMessages([]);
		setStreamError(null);
	};

	const removeConversation = async (conversationId: string) => {
		if (streaming) return;
		if (!window.confirm(m.rag_wb_chat_delete_confirm())) return;
		try {
			await deleteConversationFn({ data: { conversationId } });
			if (conversationId === activeConversationId) {
				setActiveConversationId(null);
				setMessages([]);
			}
			await loadConversations();
		} catch (error) {
			setStreamError(errorMessage(error, m.rag_wb_chat_error_generic()));
		}
	};

	const sendMessage = async () => {
		const question = input.trim();
		if (!question || streaming || !workspace.config.ready) return;
		setInput("");
		setStreamError(null);
		setStreaming(true);
		const timestamp = Date.now();
		const assistantId = `local-assistant-${timestamp}`;
		setMessages((previous) => [
			...previous,
			{
				id: `local-user-${timestamp}`,
				role: "user",
				content: question,
				citations: [],
				retrievalMode: "keyword",
				chatUsed: false,
				latencyMs: 0,
				streaming: false,
			},
			{
				id: assistantId,
				role: "assistant",
				content: "",
				citations: [],
				retrievalMode: "keyword",
				chatUsed: false,
				latencyMs: 0,
				streaming: true,
			},
		]);

		const controller = new AbortController();
		abortRef.current = controller;

		const updateAssistant = (
			updater: (message: DisplayMessage) => DisplayMessage,
		) => {
			setMessages((previous) =>
				previous.map((message) =>
					message.id === assistantId ? updater(message) : message,
				),
			);
		};

		const handleEvent = (event: RagAnswerStreamEvent) => {
			switch (event.type) {
				case "meta": {
					if (event.conversationId) {
						setActiveConversationId(event.conversationId);
					}
					updateAssistant((message) => ({
						...message,
						retrievalMode: event.retrievalMode,
					}));
					break;
				}
				case "citations": {
					updateAssistant((message) => ({
						...message,
						citations: event.citations,
					}));
					break;
				}
				case "delta": {
					updateAssistant((message) => ({
						...message,
						content: message.content + event.content,
					}));
					break;
				}
				case "done": {
					if (event.conversationId) {
						setActiveConversationId(event.conversationId);
					}
					updateAssistant((message) => ({
						...message,
						content: event.answer || message.content,
						citations: event.citations,
						retrievalMode: event.retrievalMode,
						chatUsed: event.chatUsed,
						latencyMs: event.latencyMs,
						streaming: false,
					}));
					break;
				}
				case "error": {
					setStreamError(event.message);
					updateAssistant((message) => ({ ...message, streaming: false }));
					break;
				}
			}
		};

		const handleFrame = (frame: string) => {
			const lines = frame.split(/\r?\n/);
			const dataLines: string[] = [];
			for (const line of lines) {
				if (line.startsWith("data:")) {
					dataLines.push(line.slice(5).trim());
				}
			}
			if (dataLines.length === 0) return;
			try {
				const event = JSON.parse(dataLines.join("\n")) as RagAnswerStreamEvent;
				handleEvent(event);
			} catch {
				// 忽略无法解析的事件
			}
		};

		try {
			const response = await fetch("/api/tools/rag/chat", {
				method: "POST",
				headers: { "Content-Type": "application/json" },
				credentials: "same-origin",
				body: JSON.stringify({
					workspaceId: workspace.id,
					message: question,
					conversationId: activeConversationId ?? undefined,
					scope,
				}),
				signal: controller.signal,
			});
			if (!response.ok || !response.body) {
				let message: string = m.rag_wb_chat_error_generic();
				try {
					const payload = (await response.json()) as { error?: string };
					if (payload.error) message = payload.error;
				} catch {
					// 响应不是 JSON
				}
				throw new Error(message);
			}
			const reader = response.body.getReader();
			const decoder = new TextDecoder();
			let buffer = "";
			while (true) {
				const { value, done } = await reader.read();
				if (done) break;
				buffer += decoder.decode(value, { stream: true });
				let boundary = buffer.indexOf("\n\n");
				while (boundary >= 0) {
					const frame = buffer.slice(0, boundary);
					buffer = buffer.slice(boundary + 2);
					handleFrame(frame);
					boundary = buffer.indexOf("\n\n");
				}
			}
			if (buffer.trim()) handleFrame(buffer);
		} catch (error) {
			if (!controller.signal.aborted) {
				setStreamError(errorMessage(error, m.rag_wb_chat_error_generic()));
			}
		} finally {
			setMessages((previous) =>
				previous
					.map((message) =>
						message.id === assistantId
							? { ...message, streaming: false }
							: message,
					)
					.filter(
						(message) =>
							!(message.id === assistantId && !message.content.trim()),
					),
			);
			abortRef.current = null;
			setStreaming(false);
			await loadConversations();
		}
	};

	const stopStreaming = () => {
		abortRef.current?.abort();
	};

	const onSubmit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		void sendMessage();
	};

	const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
		if (
			event.key === "Enter" &&
			!event.shiftKey &&
			!event.nativeEvent.isComposing
		) {
			event.preventDefault();
			void sendMessage();
		}
	};

	return (
		<div className="flex h-full min-h-0 flex-col md:flex-row">
			<aside className="flex max-h-44 w-full shrink-0 flex-col border-b border-(--chip-line) bg-(--surface)/40 md:max-h-none md:w-60 md:border-r md:border-b-0">
				<div className="flex items-center justify-between gap-2 border-b border-(--chip-line) px-3 py-2.5">
					<span className="text-[0.68rem] font-medium uppercase tracking-[0.12em] text-(--ink-soft)">
						{m.rag_wb_chat_conversations()}
					</span>
					<button
						type="button"
						className={wbGhostButtonClass}
						disabled={streaming}
						onClick={startNewConversation}
					>
						<Plus size={12} aria-hidden="true" />
						{m.rag_wb_chat_new()}
					</button>
				</div>
				<div className="min-h-0 flex-1 space-y-1 overflow-y-auto p-2">
					{conversations.length === 0 ? (
						<p className="px-2 py-3 text-[0.68rem] leading-5 text-(--ink-soft)">
							{m.rag_wb_chat_empty()}
						</p>
					) : (
						conversations.map((conversation) => {
							const active = conversation.id === activeConversationId;
							return (
								<div
									key={conversation.id}
									className={`group flex items-start gap-1 rounded-lg border px-2 py-2 transition ${
										active
											? "border-(--sakura)/40 bg-(--sakura)/10"
											: "border-transparent hover:border-(--chip-line) hover:bg-(--chip-bg)"
									}`}
								>
									<button
										type="button"
										className="min-w-0 flex-1 text-left"
										disabled={streaming}
										onClick={() => void openConversation(conversation.id)}
									>
										<span className="block truncate text-xs text-(--ink)">
											{conversation.title}
										</span>
										<span className="mt-0.5 block font-mono text-[0.58rem] text-(--ink-soft)/80">
											{new Date(conversation.updatedAt).toLocaleString()}
										</span>
									</button>
									<button
										type="button"
										className="shrink-0 rounded-md p-1 text-(--ink-soft) opacity-70 transition hover:text-(--sakura-deep) group-hover:opacity-100"
										aria-label={m.rag_wb_chat_delete()}
										disabled={streaming}
										onClick={() => void removeConversation(conversation.id)}
									>
										<Trash2 size={12} aria-hidden="true" />
									</button>
								</div>
							);
						})
					)}
				</div>
			</aside>

			<section className="flex min-h-0 flex-1 flex-col">
				{!workspace.config.ready ? (
					<div className="flex flex-1 items-center justify-center p-6">
						<div className={`${wbCardClass} w-full max-w-md p-6 text-center`}>
							<AlertCircle
								className="mx-auto text-(--sakura)"
								size={26}
								aria-hidden="true"
							/>
							<h2 className="display-title mt-3 text-lg font-bold text-(--ink)">
								{m.rag_wb_chat_not_ready_title()}
							</h2>
							<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
								{m.rag_wb_chat_not_ready_desc()}
							</p>
							<button
								type="button"
								className={`${wbPrimaryButtonClass} mt-4`}
								onClick={onOpenConfig}
							>
								{m.rag_wb_go_config()}
							</button>
						</div>
					</div>
				) : (
					<>
						<div className="flex flex-wrap items-center justify-between gap-2 border-b border-(--chip-line) px-4 py-2.5">
							<div className="flex items-center gap-2">
								<label
									htmlFor="rag-chat-scope"
									className="text-[0.68rem] text-(--ink-soft)"
								>
									{m.rag_wb_chat_scope_label()}
								</label>
								<select
									id="rag-chat-scope"
									value={scope}
									onChange={(event) =>
										setScope(event.target.value as KnowledgeScope)
									}
									className="rounded-lg border border-(--chip-line) bg-(--surface) px-2.5 py-1.5 text-xs text-(--ink) outline-none focus:border-(--sakura)/60"
								>
									<option value="all">{m.rag_scope_all()}</option>
									<option value="platform">{m.rag_scope_platform()}</option>
									<option value="personal">{m.rag_scope_personal()}</option>
								</select>
							</div>
							<span className="font-mono text-[0.64rem] text-(--ink-soft)/70">
								{workspace.name}
							</span>
						</div>

						<div
							ref={messagesRef}
							className="min-h-0 flex-1 overflow-y-auto px-4 py-5"
						>
							<div className="mx-auto max-w-3xl space-y-4">
								{loadingConversation ? (
									<div className="flex items-center justify-center gap-2 py-10 text-xs text-(--ink-soft)">
										<Loader2
											className="animate-spin"
											size={14}
											aria-hidden="true"
										/>
										{m.rag_wb_loading()}
									</div>
								) : messages.length === 0 ? (
									<div className="flex min-h-[50vh] flex-col items-center justify-center text-center">
										<span className="flex h-12 w-12 items-center justify-center rounded-2xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
											<MessageSquare size={22} aria-hidden="true" />
										</span>
										<h2 className="display-title mt-4 text-lg font-bold text-(--ink)">
											{m.rag_wb_chat_welcome_title()}
										</h2>
										<p className="mt-2 max-w-md text-xs leading-6 text-(--ink-soft)">
											{m.rag_wb_chat_welcome_desc()}
										</p>
									</div>
								) : (
									messages.map((message) =>
										message.role === "user" ? (
											<div key={message.id} className="flex justify-end">
												<div className="max-w-[85%] rounded-2xl rounded-br-md border border-(--sakura)/30 bg-(--sakura)/12 px-3.5 py-2.5">
													<span className="block text-[0.6rem] font-medium uppercase tracking-[0.12em] text-(--ink-soft)">
														{m.rag_wb_chat_you()}
													</span>
													<p className="mt-1 whitespace-pre-wrap break-words text-sm leading-7 text-(--ink)">
														{message.content}
													</p>
												</div>
											</div>
										) : (
											<div key={message.id} className={`${wbCardClass} p-4`}>
												<div className="flex items-center justify-between gap-2">
													<span className="flex items-center gap-1.5 text-[0.62rem] font-medium uppercase tracking-[0.12em] text-(--ink-soft)">
														<BookOpen size={12} aria-hidden="true" />
														{m.rag_wb_chat_assistant()}
													</span>
													{!message.streaming && (
														<span className="flex flex-wrap items-center gap-1.5 font-mono text-[0.6rem] text-(--ink-soft)">
															<span className="rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-0.5">
																{message.retrievalMode === "hybrid"
																	? m.rag_mode_hybrid()
																	: m.rag_mode_keyword()}
															</span>
															{message.latencyMs > 0 && (
																<span>
																	{m.rag_meta_latency({
																		ms: message.latencyMs,
																	})}
																</span>
															)}
														</span>
													)}
												</div>
												{message.content ? (
													<ChatMarkdown content={message.content} />
												) : (
													<p className="mt-2.5 flex items-center gap-2 text-xs text-(--ink-soft)">
														<Loader2
															className="animate-spin"
															size={13}
															aria-hidden="true"
														/>
														{m.rag_wb_chat_thinking()}
													</p>
												)}
												{message.streaming && message.content && (
													<span className="ml-1 inline-block h-4 w-1.5 animate-pulse bg-(--sakura) align-middle" />
												)}
												{!message.streaming &&
													!message.chatUsed &&
													message.citations.length > 0 && (
														<p className="mt-2 text-[0.68rem] text-(--ink-soft)">
															{m.rag_fallback_note()}
														</p>
													)}
												{message.citations.length > 0 && (
													<div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-(--chip-line) pt-2.5">
														<span className="text-[0.6rem] font-medium uppercase tracking-[0.1em] text-(--ink-soft)">
															{m.rag_citations_title()}
														</span>
														{message.citations.map((citation, index) => {
															const meta = [
																citation.headingPath,
																citation.page
																	? m.rag_citation_page({
																			page: citation.page,
																		})
																	: "",
															].filter(Boolean);
															const label = `[${index + 1}] ${citation.title}${
																meta.length > 0 ? ` · ${meta.join(" · ")}` : ""
															}`;
															const tooltip = [
																citation.title,
																citation.headingPath,
																citation.snippet,
															]
																.filter(Boolean)
																.join("\n");
															const pillClass =
																"inline-flex max-w-[220px] items-center rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-0.5 text-[0.64rem] text-(--ink-soft) transition hover:border-(--sakura)/40 hover:text-(--ink)";
															const key = `${message.id}-${citation.chunkId || citation.title}`;
															return citation.sourceUrl ? (
																<a
																	key={key}
																	href={citation.sourceUrl}
																	target="_blank"
																	rel="noopener noreferrer"
																	title={tooltip}
																	className={pillClass}
																>
																	<span className="truncate">{label}</span>
																</a>
															) : (
																<span
																	key={key}
																	title={tooltip}
																	className={pillClass}
																>
																	<span className="truncate">{label}</span>
																</span>
															);
														})}
													</div>
												)}
											</div>
										),
									)
								)}
							</div>
						</div>

						<form
							onSubmit={onSubmit}
							className="border-t border-(--chip-line) bg-(--surface)/40 px-4 py-3"
						>
							<div className="mx-auto max-w-3xl">
								{streamError && (
									<p className="mb-2 flex items-start gap-1.5 text-xs leading-5 text-(--sakura-deep)">
										<AlertCircle
											size={13}
											className="mt-0.5 shrink-0"
											aria-hidden="true"
										/>
										{streamError}
									</p>
								)}
								<div className="flex items-end gap-2">
									<textarea
										value={input}
										onChange={(event) => setInput(event.target.value)}
										onKeyDown={onKeyDown}
										rows={2}
										maxLength={2000}
										placeholder={m.rag_wb_chat_placeholder()}
										className={`${wbInputClass} min-h-[52px] flex-1 resize-none leading-6`}
									/>
									{streaming ? (
										<button
											type="button"
											className={wbGhostButtonClass}
											onClick={stopStreaming}
										>
											<Square size={13} aria-hidden="true" />
											{m.rag_wb_chat_stop()}
										</button>
									) : (
										<button
											type="submit"
											disabled={!input.trim()}
											className={wbPrimaryButtonClass}
										>
											<Send size={13} aria-hidden="true" />
											{m.rag_wb_chat_send()}
										</button>
									)}
								</div>
							</div>
						</form>
					</>
				)}
			</section>
		</div>
	);
}
