import type {
	AnnouncementAudience,
	AnnouncementKind,
	AnnouncementPreviewView,
	AnnouncementRecipientView,
	AnnouncementStatus,
	AnnouncementView,
} from "@dam/contracts/notifications/announcement";
import {
	Clock,
	Eye,
	Loader2,
	Mail,
	Megaphone,
	Pencil,
	Plus,
	RefreshCw,
	Send,
	Trash2,
	Users,
	X,
	XCircle,
} from "lucide-react";
import { useState } from "react";
import { MarkdownContent } from "#/components/markdown-content";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { cn } from "#/lib/utils";
import {
	cancelAnnouncementFn,
	createAnnouncementFn,
	deleteAnnouncementFn,
	listAnnouncementRecipientsFn,
	listAnnouncementsFn,
	previewAnnouncementFn,
	retryAnnouncementFn,
	sendAnnouncementFn,
	sendAnnouncementTestFn,
	updateAnnouncementFn,
} from "./announcement.functions";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/50 focus:border-(--sakura)";
const labelClass =
	"font-mono text-[0.66rem] tracking-[0.08em] text-(--ink-soft) uppercase";
const hintClass = "text-[0.68rem] leading-5 text-(--ink-soft)";

const KIND_LABELS: Record<AnnouncementKind, string> = {
	release: "上线通知",
	announcement: "站点公告",
	maintenance: "维护通知",
};

const STATUS_LABELS: Record<AnnouncementStatus, string> = {
	draft: "草稿",
	scheduled: "定时中",
	sending: "发送中",
	sent: "已发送",
	failed: "发送失败",
	cancelled: "已取消",
};

const STATUS_CLASS: Record<AnnouncementStatus, string> = {
	draft: "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft)",
	scheduled: "border-amber-400/40 bg-amber-500/10 text-amber-200",
	sending: "border-sky-400/40 bg-sky-500/10 text-sky-200",
	sent: "border-emerald-400/40 bg-emerald-500/10 text-emerald-200",
	failed: "border-red-400/40 bg-red-500/10 text-red-200",
	cancelled: "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft)",
};

const SOURCE_LABELS: Record<string, string> = {
	manual: "站点管理",
	api: "API",
	mcp: "MCP",
	github: "GitHub",
};

const RECIPIENT_STATUS_LABELS: Record<string, string> = {
	pending: "待投递",
	sent: "已送达",
	skipped: "已跳过",
	failed: "失败",
};

type AudienceType = AnnouncementAudience["type"];

interface EditorState {
	id: string | null;
	title: string;
	summary: string;
	bodyMarkdown: string;
	link: string;
	kind: AnnouncementKind;
	inApp: boolean;
	email: boolean;
	audienceType: AudienceType;
	audienceText: string;
	scheduledAt: string;
	aiSummary: string;
}

function emptyEditor(): EditorState {
	return {
		id: null,
		title: "",
		summary: "",
		bodyMarkdown: "",
		link: "",
		kind: "announcement",
		inApp: true,
		email: true,
		audienceType: "all",
		audienceText: "",
		scheduledAt: "",
		aiSummary: "",
	};
}

function editorFromAnnouncement(item: AnnouncementView): EditorState {
	const audience = item.audience;
	return {
		id: item.id,
		title: item.title,
		summary: item.summary,
		bodyMarkdown: item.bodyMarkdown,
		link: item.link ?? "",
		kind: item.kind,
		inApp: item.channels.includes("in_app"),
		email: item.channels.includes("email"),
		audienceType: audience.type,
		audienceText:
			audience.type === "logins"
				? audience.logins.join("\n")
				: audience.type === "emails"
					? audience.emails.join("\n")
					: "",
		scheduledAt: toLocalDateTimeInput(item.scheduledAt),
		aiSummary: item.aiSummary ?? "",
	};
}

function toLocalDateTimeInput(iso: string | null): string {
	if (!iso) return "";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "";
	const pad = (value: number) => `${value}`.padStart(2, "0");
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function formatDate(iso: string | null): string {
	if (!iso) return "—";
	return `${iso.slice(0, 16).replace("T", " ")} UTC`;
}

function parseAudience(type: AudienceType, text: string): AnnouncementAudience {
	const parts = text
		.split(/[\n,;，；]+/)
		.map((item) => item.trim())
		.filter(Boolean);
	if (type === "logins") {
		return {
			type: "logins",
			logins: parts.map((item) => item.replace(/^@/, "")),
		};
	}
	if (type === "emails") {
		return { type: "emails", emails: parts };
	}
	return { type };
}

function describeAudience(audience: AnnouncementAudience): string {
	if (audience.type === "all") return "全部注册用户";
	if (audience.type === "owners") return "仅站长";
	if (audience.type === "logins") {
		return `指定登录名（${audience.logins.length}）：${audience.logins.slice(0, 3).join(", ")}${audience.logins.length > 3 ? " …" : ""}`;
	}
	return `指定邮箱（${audience.emails.length}）：${audience.emails.slice(0, 3).join(", ")}${audience.emails.length > 3 ? " …" : ""}`;
}

function describeChannels(channels: AnnouncementView["channels"]): string {
	return channels
		.map((channel) => (channel === "in_app" ? "站内通知" : "邮件"))
		.join(" + ");
}

function isEditableStatus(status: AnnouncementStatus): boolean {
	return status === "draft" || status === "scheduled" || status === "failed";
}

export function AdminAnnouncementsPanel({
	initial,
}: {
	initial: AnnouncementView[];
}) {
	const [items, setItems] = useState(initial);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [workingId, setWorkingId] = useState<string | null>(null);
	const [refreshing, setRefreshing] = useState(false);

	const [editorOpen, setEditorOpen] = useState(false);
	const [editor, setEditor] = useState<EditorState>(emptyEditor);
	const [formError, setFormError] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [preview, setPreview] = useState<AnnouncementPreviewView | null>(null);
	const [previewError, setPreviewError] = useState<string | null>(null);
	const [previewing, setPreviewing] = useState(false);

	const [sendTarget, setSendTarget] = useState<AnnouncementView | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<AnnouncementView | null>(
		null,
	);
	const [testTarget, setTestTarget] = useState<AnnouncementView | null>(null);
	const [testEmail, setTestEmail] = useState("");
	const [recipientsTarget, setRecipientsTarget] =
		useState<AnnouncementView | null>(null);
	const [recipients, setRecipients] = useState<AnnouncementRecipientView[]>([]);
	const [recipientsLoading, setRecipientsLoading] = useState(false);

	const refresh = async () => {
		setRefreshing(true);
		try {
			const result = await listAnnouncementsFn();
			if (result.allowed) setItems(result.items);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "刷新通知消息失败");
		} finally {
			setRefreshing(false);
		}
	};

	const replaceItem = (next: AnnouncementView) => {
		setItems((prev) => {
			const exists = prev.some((item) => item.id === next.id);
			return exists
				? prev.map((item) => (item.id === next.id ? next : item))
				: [next, ...prev];
		});
	};

	const openCreate = () => {
		setEditor(emptyEditor());
		setPreview(null);
		setPreviewError(null);
		setFormError(null);
		setEditorOpen(true);
	};

	const openEdit = (item: AnnouncementView) => {
		setEditor(editorFromAnnouncement(item));
		setPreview(null);
		setPreviewError(null);
		setFormError(null);
		setEditorOpen(true);
	};

	const buildDraft = (state: EditorState): Record<string, unknown> => {
		const channels: Array<"in_app" | "email"> = [];
		if (state.inApp) channels.push("in_app");
		if (state.email) channels.push("email");
		return {
			title: state.title.trim(),
			summary: state.summary.trim(),
			bodyMarkdown: state.bodyMarkdown.trim(),
			link: state.link.trim() || null,
			kind: state.kind,
			channels,
			audience: parseAudience(state.audienceType, state.audienceText),
			scheduledAt: state.scheduledAt
				? new Date(state.scheduledAt).toISOString()
				: null,
			aiSummary: state.aiSummary.trim() || null,
		};
	};

	const validateForm = (state: EditorState): string | null => {
		if (!state.title.trim()) return "请填写通知标题";
		if (!state.bodyMarkdown.trim()) return "请填写 Markdown 正文";
		if (!state.inApp && !state.email) return "至少选择一种发送通道";
		if (state.audienceType === "logins") {
			const audience = parseAudience("logins", state.audienceText);
			if (audience.type === "logins" && audience.logins.length === 0) {
				return "请填写至少一个 GitHub 登录名";
			}
		}
		if (state.audienceType === "emails") {
			const audience = parseAudience("emails", state.audienceText);
			if (audience.type === "emails" && audience.emails.length === 0) {
				return "请填写至少一个收件邮箱";
			}
		}
		return null;
	};

	const handleSave = async (mode: "draft" | "publish") => {
		const invalid = validateForm(editor);
		if (invalid) {
			setFormError(invalid);
			return;
		}
		setSaving(true);
		setFormError(null);
		setError(null);
		setNotice(null);
		try {
			const draft = buildDraft(editor);
			if (editor.id) {
				const updated = await updateAnnouncementFn({
					data: { id: editor.id, data: draft },
				});
				replaceItem(updated);
				if (mode === "publish") {
					const result = await sendAnnouncementFn({
						data: {
							id: editor.id,
							scheduledAt: draft.scheduledAt ? String(draft.scheduledAt) : null,
						},
					});
					replaceItem(result.announcement);
					setNotice(
						result.announcement.status === "scheduled"
							? `已保存并定时发送：${result.announcement.title}`
							: `已保存并提交发送：${result.announcement.title}`,
					);
				} else {
					setNotice(`已保存通知消息：${updated.title}`);
				}
			} else {
				const created = await createAnnouncementFn({
					data: { ...draft, mode },
				});
				replaceItem(created.announcement);
				setNotice(
					created.deduped
						? `已存在相同通知消息：${created.announcement.title}`
						: mode === "publish"
							? `已创建并提交发送：${created.announcement.title}`
							: `已创建通知消息草稿：${created.announcement.title}`,
				);
			}
			setEditorOpen(false);
			await refresh();
		} catch (cause) {
			setFormError(cause instanceof Error ? cause.message : "保存通知消息失败");
		} finally {
			setSaving(false);
		}
	};

	const handlePreview = async () => {
		setPreviewing(true);
		setPreviewError(null);
		try {
			const result = await previewAnnouncementFn({
				data: { draft: buildDraft(editor) },
			});
			setPreview(result);
		} catch (cause) {
			setPreviewError(cause instanceof Error ? cause.message : "生成预览失败");
		} finally {
			setPreviewing(false);
		}
	};

	const handleSendNow = async () => {
		if (!sendTarget) return;
		setWorkingId(sendTarget.id);
		setError(null);
		setNotice(null);
		try {
			const result = await sendAnnouncementFn({
				data: { id: sendTarget.id, scheduledAt: null },
			});
			replaceItem(result.announcement);
			setNotice(
				result.announcement.status === "sending"
					? `已开始发送：${result.announcement.title}`
					: `发送完成：${result.announcement.title}`,
			);
			setSendTarget(null);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "发送通知消息失败");
		} finally {
			setWorkingId(null);
		}
	};

	const handleCancel = async (item: AnnouncementView) => {
		setWorkingId(item.id);
		setError(null);
		setNotice(null);
		try {
			const result = await cancelAnnouncementFn({ data: { id: item.id } });
			replaceItem(result.announcement);
			setNotice(`已取消定时发送：${item.title}`);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "取消定时发送失败");
		} finally {
			setWorkingId(null);
		}
	};

	const handleDelete = async () => {
		if (!deleteTarget) return;
		setWorkingId(deleteTarget.id);
		setError(null);
		setNotice(null);
		try {
			await deleteAnnouncementFn({ data: { id: deleteTarget.id } });
			setItems((prev) => prev.filter((item) => item.id !== deleteTarget.id));
			setNotice(`已删除通知消息：${deleteTarget.title}`);
			setDeleteTarget(null);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "删除通知消息失败");
		} finally {
			setWorkingId(null);
		}
	};

	const handleSendTest = async () => {
		if (!testTarget) return;
		setWorkingId(testTarget.id);
		setError(null);
		setNotice(null);
		try {
			const result = await sendAnnouncementTestFn({
				data: { id: testTarget.id, email: testEmail.trim() || undefined },
			});
			if (result.status === "sent") {
				setNotice(`测试邮件已发送至 ${result.to ?? "当前站长邮箱"}`);
			} else if (result.status === "skipped") {
				setNotice(`测试邮件已跳过：${result.reason ?? "邮件服务未配置"}`);
			} else {
				setError(`测试邮件发送失败：${result.error ?? "未知错误"}`);
			}
			setTestTarget(null);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "测试发送失败");
		} finally {
			setWorkingId(null);
		}
	};

	const handleViewRecipients = async (item: AnnouncementView) => {
		setRecipientsTarget(item);
		setRecipients([]);
		setRecipientsLoading(true);
		try {
			const result = await listAnnouncementRecipientsFn({
				data: { id: item.id },
			});
			setRecipients(result.items);
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "读取收件人失败");
			setRecipientsTarget(null);
		} finally {
			setRecipientsLoading(false);
		}
	};

	const handleRetryFailed = async (item: AnnouncementView) => {
		setWorkingId(item.id);
		setError(null);
		setNotice(null);
		try {
			const result = await retryAnnouncementFn({ data: { id: item.id } });
			replaceItem(result.announcement);
			setNotice(
				result.requeued > 0
					? `已重新入队 ${result.requeued} 封失败邮件：${item.title}`
					: `已重新派发未送达收件人：${item.title}`,
			);
			if (recipientsTarget?.id === item.id) {
				setRecipientsLoading(true);
				const refreshed = await listAnnouncementRecipientsFn({
					data: { id: item.id },
				});
				setRecipients(refreshed.items);
			}
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "重试失败收件人失败");
		} finally {
			setRecipientsLoading(false);
			setWorkingId(null);
		}
	};

	const busy = workingId !== null;

	return (
		<div className="space-y-5">
			{error && (
				<div className="rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
					{error}
				</div>
			)}
			{notice && (
				<div className="rounded-xl border border-(--line-strong) bg-(--chip-bg) px-4 py-3 text-sm text-(--sakura)">
					{notice}
				</div>
			)}

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<div className="flex flex-wrap items-start justify-between gap-4">
					<div>
						<h2 className="display-title flex items-center gap-2 text-lg font-bold text-(--ink)">
							<Megaphone
								size={17}
								aria-hidden="true"
								className="text-(--sakura)"
							/>
							通知消息与上线公告
						</h2>
						<p className="mt-1 max-w-2xl text-xs leading-6 text-(--ink-soft)">
							编辑站点公告、维护通知或版本上线通知，支持站内通知 +
							邮件双通道发送、定时发送、测试发送与收件人投递明细。GitHub main
							分支发布后也会通过 API 自动生成上线通知草稿。
						</p>
					</div>
					<div className="flex flex-wrap items-center gap-2">
						<Button
							type="button"
							size="sm"
							variant="outline"
							onClick={() => void refresh()}
							disabled={refreshing}
						>
							<RefreshCw
								size={14}
								aria-hidden="true"
								className={refreshing ? "animate-spin" : undefined}
							/>
							刷新
						</Button>
						<Button type="button" size="sm" onClick={openCreate}>
							<Plus size={14} aria-hidden="true" />
							新建通知消息
						</Button>
					</div>
				</div>
			</Card>

			{items.length === 0 ? (
				<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
					还没有通知消息。点击「新建通知消息」创建公告或上线通知草稿。
				</Card>
			) : (
				<div className="space-y-3">
					{items.map((item) => {
						const editable = isEditableStatus(item.status);
						const canSend = item.status !== "sent" && item.status !== "sending";
						return (
							<Card
								key={item.id}
								className="island-shell hud-corners rounded-2xl p-4 md:p-5"
							>
								<div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-2">
											<Badge
												variant="outline"
												className={cn(
													"font-mono text-[0.62rem]",
													STATUS_CLASS[item.status],
												)}
											>
												{STATUS_LABELS[item.status]}
											</Badge>
											<Badge
												variant="outline"
												className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--sakura)"
											>
												{KIND_LABELS[item.kind]}
											</Badge>
											<span className="font-mono text-[0.66rem] text-(--ink-soft)">
												来源：{SOURCE_LABELS[item.source] ?? item.source}
											</span>
											{item.sourceRef && (
												<span className="font-mono text-[0.66rem] text-(--ink-soft)">
													#{item.sourceRef.slice(0, 12)}
												</span>
											)}
										</div>
										<h3 className="display-title mt-2 text-base font-bold text-(--ink)">
											{item.title}
										</h3>
										{item.summary && (
											<p className="mt-1 line-clamp-2 text-xs leading-6 text-(--ink-soft)">
												{item.summary}
											</p>
										)}
										<div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.66rem] leading-5 text-(--ink-soft)">
											<span>通道：{describeChannels(item.channels)}</span>
											<span>收件人：{describeAudience(item.audience)}</span>
											<span>创建：{formatDate(item.createdAt)}</span>
											{item.scheduledAt && (
												<span className="inline-flex items-center gap-1">
													<Clock size={11} aria-hidden="true" />
													定时：{formatDate(item.scheduledAt)}
												</span>
											)}
											{item.sentAt && (
												<span>完成：{formatDate(item.sentAt)}</span>
											)}
										</div>
										{item.recipientCount > 0 && (
											<div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 font-mono text-[0.66rem] text-(--ink-soft)">
												<span>收件人 {item.recipientCount}</span>
												<span className="text-emerald-300">
													已送达 {item.sentCount}
												</span>
												<span className="text-red-300">
													失败 {item.failedCount}
												</span>
												<span>跳过 {item.skippedCount}</span>
											</div>
										)}
									</div>

									<div className="flex flex-wrap items-center gap-2 lg:justify-end">
										{editable && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={() => openEdit(item)}
											>
												<Pencil size={13} aria-hidden="true" />
												编辑
											</Button>
										)}
										{canSend && (
											<Button
												type="button"
												size="sm"
												onClick={() => setSendTarget(item)}
												disabled={busy}
											>
												<Send size={13} aria-hidden="true" />
												{item.scheduledAt &&
												new Date(item.scheduledAt) > new Date()
													? "立即发送"
													: "发送"}
											</Button>
										)}
										<Button
											type="button"
											size="sm"
											variant="outline"
											onClick={() => {
												setTestEmail("");
												setTestTarget(item);
											}}
											disabled={busy}
										>
											<Mail size={13} aria-hidden="true" />
											测试发送
										</Button>
										{item.status === "scheduled" && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={() => void handleCancel(item)}
												disabled={busy}
											>
												<XCircle size={13} aria-hidden="true" />
												取消定时
											</Button>
										)}
										{(item.status === "failed" ||
											(item.status === "sent" && item.failedCount > 0)) && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={() => void handleRetryFailed(item)}
												disabled={busy}
											>
												<RefreshCw size={13} aria-hidden="true" />
												重试失败
											</Button>
										)}
										{item.recipientCount > 0 && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												onClick={() => void handleViewRecipients(item)}
												disabled={busy}
											>
												<Users size={13} aria-hidden="true" />
												收件人
											</Button>
										)}
										{item.status !== "sending" && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
												onClick={() => setDeleteTarget(item)}
												disabled={busy}
											>
												<Trash2 size={13} aria-hidden="true" />
												删除
											</Button>
										)}
									</div>
								</div>
							</Card>
						);
					})}
				</div>
			)}

			<Dialog open={editorOpen} onOpenChange={setEditorOpen}>
				<DialogContent className="max-h-[92vh] w-[min(96vw,1040px)] max-w-none overflow-y-auto p-5 md:p-6">
					<DialogTitle className="display-title flex items-center gap-2 text-lg font-bold text-(--ink)">
						<Megaphone
							size={17}
							aria-hidden="true"
							className="text-(--sakura)"
						/>
						{editor.id ? "编辑通知消息" : "新建通知消息"}
					</DialogTitle>
					<DialogDescription className="mt-1 text-xs leading-6 text-(--ink-soft)">
						正文使用 Markdown，预览与邮件投递都会在服务端渲染并做 XSS sanitize。
					</DialogDescription>

					<FormErrorBlock error={formError} />

					<div className="mt-4 grid gap-5 lg:grid-cols-[1.05fr_0.95fr]">
						<div className="space-y-4">
							<label className="flex flex-col gap-1.5">
								<span className={labelClass}>标题</span>
								<input
									value={editor.title}
									onChange={(event) =>
										setEditor((prev) => ({
											...prev,
											title: event.target.value,
										}))
									}
									placeholder="例如：DAM 2027.01 更新：通知消息中心上线"
									className={inputClass}
								/>
							</label>

							<label className="flex flex-col gap-1.5">
								<span className={labelClass}>
									摘要（用于站内通知与邮件导语）
								</span>
								<input
									value={editor.summary}
									onChange={(event) =>
										setEditor((prev) => ({
											...prev,
											summary: event.target.value,
										}))
									}
									placeholder="一句话说明这条通知的核心内容"
									className={inputClass}
								/>
							</label>

							<label className="flex flex-col gap-1.5">
								<span className={labelClass}>Markdown 正文</span>
								<textarea
									rows={10}
									value={editor.bodyMarkdown}
									onChange={(event) =>
										setEditor((prev) => ({
											...prev,
											bodyMarkdown: event.target.value,
										}))
									}
									placeholder={
										"## 本次更新\n\n- 新增通知消息中心\n- 支持站内通知 + 邮件双通道"
									}
									className={cn(
										inputClass,
										"resize-y font-mono text-xs leading-6",
									)}
								/>
							</label>

							<div className="grid gap-4 sm:grid-cols-2">
								<label className="flex flex-col gap-1.5">
									<span className={labelClass}>类型</span>
									<select
										value={editor.kind}
										onChange={(event) =>
											setEditor((prev) => ({
												...prev,
												kind: event.target.value as AnnouncementKind,
											}))
										}
										className={inputClass}
									>
										<option value="announcement">站点公告</option>
										<option value="release">上线通知</option>
										<option value="maintenance">维护通知</option>
									</select>
								</label>

								<label className="flex flex-col gap-1.5">
									<span className={labelClass}>跳转链接（可选）</span>
									<input
										value={editor.link}
										onChange={(event) =>
											setEditor((prev) => ({
												...prev,
												link: event.target.value,
											}))
										}
										placeholder="/blog 或 https://..."
										className={inputClass}
									/>
								</label>
							</div>

							<div className="grid gap-4 sm:grid-cols-2">
								<fieldset className="flex flex-col gap-2">
									<legend className={labelClass}>发送通道</legend>
									<div className="flex flex-wrap gap-4 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2.5 text-xs text-(--ink)">
										<label className="inline-flex items-center gap-2">
											<input
												type="checkbox"
												checked={editor.inApp}
												onChange={(event) =>
													setEditor((prev) => ({
														...prev,
														inApp: event.target.checked,
													}))
												}
												className="accent-(--sakura)"
											/>
											站内通知
										</label>
										<label className="inline-flex items-center gap-2">
											<input
												type="checkbox"
												checked={editor.email}
												onChange={(event) =>
													setEditor((prev) => ({
														...prev,
														email: event.target.checked,
													}))
												}
												className="accent-(--sakura)"
											/>
											邮件
										</label>
									</div>
								</fieldset>

								<label className="flex flex-col gap-1.5">
									<span className={labelClass}>
										定时发送（可选，留空立即发送）
									</span>
									<input
										type="datetime-local"
										value={editor.scheduledAt}
										onChange={(event) =>
											setEditor((prev) => ({
												...prev,
												scheduledAt: event.target.value,
											}))
										}
										className={inputClass}
									/>
								</label>
							</div>

							<label className="flex flex-col gap-1.5">
								<span className={labelClass}>收件人范围</span>
								<select
									value={editor.audienceType}
									onChange={(event) =>
										setEditor((prev) => ({
											...prev,
											audienceType: event.target.value as AudienceType,
											audienceText:
												event.target.value === "logins" ||
												event.target.value === "emails"
													? prev.audienceText
													: "",
										}))
									}
									className={inputClass}
								>
									<option value="all">全部注册用户</option>
									<option value="owners">仅站长</option>
									<option value="logins">指定 GitHub 登录名</option>
									<option value="emails">指定邮箱（可含站外邮箱）</option>
								</select>
							</label>

							{(editor.audienceType === "logins" ||
								editor.audienceType === "emails") && (
								<label className="flex flex-col gap-1.5">
									<span className={labelClass}>
										{editor.audienceType === "logins"
											? "GitHub 登录名（每行 / 逗号分隔）"
											: "收件邮箱（每行 / 逗号分隔）"}
									</span>
									<textarea
										rows={3}
										value={editor.audienceText}
										onChange={(event) =>
											setEditor((prev) => ({
												...prev,
												audienceText: event.target.value,
											}))
										}
										placeholder={
											editor.audienceType === "logins"
												? "luhanxin\nother-user"
												: "owner@example.com"
										}
										className={cn(inputClass, "resize-y font-mono text-xs")}
									/>
									<span className={hintClass}>
										指定登录名仅匹配已注册站点用户；指定邮箱会同时匹配注册用户与站外邮箱（站外邮箱只发邮件）。
									</span>
								</label>
							)}

							<label className="flex flex-col gap-1.5">
								<span className={labelClass}>
									AI 总结（可选，预留给 GitHub AI 代码审查摘要）
								</span>
								<textarea
									rows={2}
									value={editor.aiSummary}
									onChange={(event) =>
										setEditor((prev) => ({
											...prev,
											aiSummary: event.target.value,
										}))
									}
									placeholder="留空则只使用摘要与正文"
									className={cn(inputClass, "resize-y text-xs")}
								/>
							</label>
						</div>

						<div className="space-y-4">
							<div className="flex flex-wrap items-center justify-between gap-2">
								<p className={labelClass}>实时预览</p>
								<Button
									type="button"
									size="sm"
									variant="outline"
									onClick={() => void handlePreview()}
									disabled={previewing}
								>
									{previewing ? (
										<Loader2
											size={13}
											aria-hidden="true"
											className="animate-spin"
										/>
									) : (
										<Eye size={13} aria-hidden="true" />
									)}
									生成预览
								</Button>
							</div>

							{previewError && (
								<p className="rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
									{previewError}
								</p>
							)}

							{preview ? (
								<div className="space-y-4 rounded-2xl border border-(--line) bg-(--chip-bg) p-4">
									<div>
										<p className={labelClass}>邮件主题</p>
										<p className="mt-1 text-sm font-semibold text-(--ink)">
											{preview.subject}
										</p>
									</div>
									<div className="grid grid-cols-3 gap-2 text-center font-mono text-[0.64rem] text-(--ink-soft)">
										<div className="rounded-xl border border-(--line) bg-(--surface) px-2 py-2">
											<p className="text-base font-bold text-(--ink)">
												{preview.audiencePreview.total}
											</p>
											预计收件人
										</div>
										<div className="rounded-xl border border-(--line) bg-(--surface) px-2 py-2">
											<p className="text-base font-bold text-(--ink)">
												{preview.audiencePreview.inAppRecipients}
											</p>
											站内通知
										</div>
										<div className="rounded-xl border border-(--line) bg-(--surface) px-2 py-2">
											<p className="text-base font-bold text-(--ink)">
												{preview.audiencePreview.emailRecipients}
											</p>
											邮件
										</div>
									</div>
									{preview.audiencePreview.sample.length > 0 && (
										<p className="font-mono text-[0.64rem] leading-5 text-(--ink-soft)">
											示例收件人：
											{preview.audiencePreview.sample
												.map((item) => item.login || item.email || "—")
												.join("、")}
										</p>
									)}
									{preview.summary && (
										<p className="text-xs leading-6 text-(--ink-soft)">
											{preview.summary}
										</p>
									)}
									{preview.aiSummary && (
										<div className="rounded-xl border border-(--sakura)/30 bg-(--sakura)/5 px-3 py-2 text-xs leading-6 text-(--ink-soft)">
											<span className="font-mono text-[0.62rem] text-(--sakura)">
												AI 摘要
											</span>
											<p className="mt-1">{preview.aiSummary}</p>
										</div>
									)}
									<MarkdownContent
										html={preview.bodyHtml}
										className="rounded-xl border border-(--line) bg-(--surface) px-4 py-3 text-sm"
									/>
									<div>
										<p className={labelClass}>站内通知正文</p>
										<p className="mt-1 whitespace-pre-wrap text-xs leading-6 text-(--ink-soft)">
											{preview.notificationBody}
										</p>
									</div>
									<p className="truncate font-mono text-[0.64rem] text-(--ink-soft)">
										跳转链接：{preview.linkUrl}
									</p>
								</div>
							) : (
								<div className="rounded-2xl border border-dashed border-(--line) px-4 py-10 text-center text-xs leading-6 text-(--ink-soft)">
									点击「生成预览」查看渲染后的正文、邮件主题与预计收件人数。
								</div>
							)}
						</div>
					</div>

					<div className="mt-5 flex flex-wrap items-center justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => setEditorOpen(false)}
							disabled={saving}
						>
							<X size={13} aria-hidden="true" />
							取消
						</Button>
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => void handleSave("draft")}
							disabled={saving}
						>
							{saving && (
								<Loader2
									size={13}
									aria-hidden="true"
									className="animate-spin"
								/>
							)}
							{editor.id ? "保存修改" : "保存草稿"}
						</Button>
						<Button
							type="button"
							size="sm"
							onClick={() => void handleSave("publish")}
							disabled={saving}
						>
							<Send size={13} aria-hidden="true" />
							{editor.scheduledAt ? "保存并定时发送" : "保存并发送"}
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog
				open={sendTarget !== null}
				onOpenChange={(open) => !open && setSendTarget(null)}
			>
				<DialogContent className="w-[min(94vw,460px)]">
					<DialogTitle className="display-title flex items-center gap-2 text-base font-bold text-(--ink)">
						<Send size={16} aria-hidden="true" className="text-(--sakura)" />
						确认发送通知消息
					</DialogTitle>
					<DialogDescription className="mt-2 text-xs leading-6 text-(--ink-soft)">
						{sendTarget
							? `将立即向「${describeAudience(sendTarget.audience)}」发送「${sendTarget.title}」，通道：${describeChannels(sendTarget.channels)}。站内通知写入后不可撤回，邮件由 Outbox 异步投递。`
							: ""}
					</DialogDescription>
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => setSendTarget(null)}
							disabled={busy}
						>
							取消
						</Button>
						<Button
							type="button"
							size="sm"
							onClick={() => void handleSendNow()}
							disabled={busy}
						>
							{busy ? (
								<Loader2
									size={13}
									aria-hidden="true"
									className="animate-spin"
								/>
							) : (
								<Send size={13} aria-hidden="true" />
							)}
							确认发送
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog
				open={testTarget !== null}
				onOpenChange={(open) => !open && setTestTarget(null)}
			>
				<DialogContent className="w-[min(94vw,460px)]">
					<DialogTitle className="display-title flex items-center gap-2 text-base font-bold text-(--ink)">
						<Mail size={16} aria-hidden="true" className="text-(--sakura)" />
						测试发送
					</DialogTitle>
					<DialogDescription className="mt-2 text-xs leading-6 text-(--ink-soft)">
						只向测试邮箱发送一封公告样式的邮件，不会写入站内通知或影响发送统计。留空时发送到当前站长账号邮箱。
					</DialogDescription>
					<label className="mt-4 flex flex-col gap-1.5">
						<span className={labelClass}>测试收件邮箱</span>
						<input
							type="email"
							value={testEmail}
							onChange={(event) => setTestEmail(event.target.value)}
							placeholder="you@example.com"
							className={inputClass}
						/>
					</label>
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => setTestTarget(null)}
							disabled={busy}
						>
							取消
						</Button>
						<Button
							type="button"
							size="sm"
							onClick={() => void handleSendTest()}
							disabled={busy}
						>
							{busy ? (
								<Loader2
									size={13}
									aria-hidden="true"
									className="animate-spin"
								/>
							) : (
								<Mail size={13} aria-hidden="true" />
							)}
							发送测试邮件
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog
				open={deleteTarget !== null}
				onOpenChange={(open) => !open && setDeleteTarget(null)}
			>
				<DialogContent className="w-[min(94vw,440px)]">
					<DialogTitle className="display-title flex items-center gap-2 text-base font-bold text-(--ink)">
						<Trash2 size={16} aria-hidden="true" className="text-red-300" />
						删除通知消息
					</DialogTitle>
					<DialogDescription className="mt-2 text-xs leading-6 text-(--ink-soft)">
						{deleteTarget
							? `确认删除「${deleteTarget.title}」？其收件人投递记录会一并删除，已发送的站内通知与邮件不会撤回。`
							: ""}
					</DialogDescription>
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							size="sm"
							onClick={() => setDeleteTarget(null)}
							disabled={busy}
						>
							取消
						</Button>
						<Button
							type="button"
							size="sm"
							variant="outline"
							className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
							onClick={() => void handleDelete()}
							disabled={busy}
						>
							{busy ? (
								<Loader2
									size={13}
									aria-hidden="true"
									className="animate-spin"
								/>
							) : (
								<Trash2 size={13} aria-hidden="true" />
							)}
							确认删除
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog
				open={recipientsTarget !== null}
				onOpenChange={(open) => !open && setRecipientsTarget(null)}
			>
				<DialogContent className="max-h-[85vh] w-[min(96vw,760px)] max-w-none overflow-y-auto p-5 md:p-6">
					<DialogTitle className="display-title flex items-center gap-2 text-base font-bold text-(--ink)">
						<Users size={16} aria-hidden="true" className="text-(--sakura)" />
						收件人投递明细
					</DialogTitle>
					<DialogDescription className="mt-1 text-xs leading-6 text-(--ink-soft)">
						{recipientsTarget
							? `${recipientsTarget.title} · 共 ${recipientsTarget.recipientCount} 位收件人`
							: ""}
					</DialogDescription>
					{recipientsLoading ? (
						<div className="mt-6 flex items-center justify-center gap-2 py-8 text-xs text-(--ink-soft)">
							<Loader2 size={14} aria-hidden="true" className="animate-spin" />
							正在读取收件人…
						</div>
					) : recipients.length === 0 ? (
						<p className="mt-6 rounded-xl border border-dashed border-(--line) px-4 py-8 text-center text-xs text-(--ink-soft)">
							暂无收件人记录
						</p>
					) : (
						<div className="mt-4 overflow-x-auto rounded-xl border border-(--line)">
							<table className="w-full min-w-[560px] text-left text-xs">
								<thead className="bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)">
									<tr>
										<th className="px-3 py-2 font-normal">收件人</th>
										<th className="px-3 py-2 font-normal">邮箱</th>
										<th className="px-3 py-2 font-normal">状态</th>
										<th className="px-3 py-2 font-normal">已投递通道</th>
										<th className="px-3 py-2 font-normal">说明</th>
									</tr>
								</thead>
								<tbody>
									{recipients.map((recipient) => (
										<tr
											key={recipient.id}
											className="border-t border-(--line) text-(--ink-soft)"
										>
											<td className="px-3 py-2 font-mono text-(--ink)">
												{recipient.login ? `@${recipient.login}` : "站外邮箱"}
											</td>
											<td className="px-3 py-2 font-mono">
												{recipient.email ?? "—"}
											</td>
											<td className="px-3 py-2">
												{RECIPIENT_STATUS_LABELS[recipient.status] ??
													recipient.status}
											</td>
											<td className="px-3 py-2 font-mono">
												{recipient.channelsSent.length > 0
													? recipient.channelsSent
															.map((channel) =>
																channel === "in_app" ? "站内" : "邮件",
															)
															.join(" + ")
													: "—"}
											</td>
											<td className="max-w-[220px] truncate px-3 py-2 font-mono text-[0.64rem]">
												{recipient.error ??
													(recipient.sentAt
														? formatDate(recipient.sentAt)
														: "—")}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</DialogContent>
			</Dialog>
		</div>
	);
}

function FormErrorBlock({ error }: { error: string | null }) {
	if (!error) return null;
	return (
		<p className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 px-3 py-2 text-xs text-red-200">
			{error}
		</p>
	);
}
