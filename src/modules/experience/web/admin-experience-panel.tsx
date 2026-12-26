import { useRouter } from "@tanstack/react-router";
import {
	ArrowDown,
	ArrowUp,
	Loader2,
	Pencil,
	Plus,
	Trash2,
} from "lucide-react";
import { useState } from "react";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import type {
	ExperienceAdminView,
	ExperienceCategory,
	ExperienceType,
} from "#/modules/experience/domain/experience";
import { formatDateRange } from "#/modules/experience/domain/experience";
import {
	createExperienceFn,
	deleteExperienceFn,
	reorderExperiencesFn,
	updateExperienceFn,
} from "./functions";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

const CATEGORY_OPTIONS: Array<{ value: ExperienceCategory; label: string }> = [
	{ value: "work", label: "工作 / 实习" },
	{ value: "campus", label: "校园经历" },
	{ value: "github", label: "GitHub / 开源" },
];

const TYPE_OPTIONS: Array<{ value: ExperienceType | ""; label: string }> = [
	{ value: "", label: "不设置" },
	{ value: "full-time", label: "全职" },
	{ value: "internship", label: "实习" },
	{ value: "part-time", label: "兼职" },
	{ value: "contract", label: "合同" },
];

let linkRowCounter = 0;
function makeLinkRowId(): string {
	linkRowCounter += 1;
	return `link-${Date.now()}-${linkRowCounter}`;
}

interface LinkFormRow {
	id: string;
	label: string;
	labelEn: string;
	url: string;
}

interface ExperienceFormState {
	id?: string;
	category: ExperienceCategory;
	type: ExperienceType | "";
	company: string;
	companyEn: string;
	companyLogo: string;
	backgroundImage: string;
	coverImage: string;
	role: string;
	roleEn: string;
	department: string;
	departmentEn: string;
	location: string;
	locationEn: string;
	startDate: string;
	endDate: string;
	summary: string;
	summaryEn: string;
	highlights: string;
	highlightsEn: string;
	techStack: string;
	relatedProjectIds: string;
	links: LinkFormRow[];
	visible: boolean;
}

const EMPTY_FORM: ExperienceFormState = {
	category: "work",
	type: "internship",
	company: "",
	companyEn: "",
	companyLogo: "",
	backgroundImage: "",
	coverImage: "",
	role: "",
	roleEn: "",
	department: "",
	departmentEn: "",
	location: "",
	locationEn: "",
	startDate: "",
	endDate: "",
	summary: "",
	summaryEn: "",
	highlights: "",
	highlightsEn: "",
	techStack: "",
	relatedProjectIds: "",
	links: [],
	visible: true,
};

function formFromExperience(entry: ExperienceAdminView): ExperienceFormState {
	return {
		id: entry.id,
		category: entry.category === "project" ? "work" : entry.category,
		type: entry.type ?? "",
		company: entry.company,
		companyEn: entry.companyEn ?? "",
		companyLogo: entry.companyLogo ?? "",
		backgroundImage: entry.backgroundImage ?? "",
		coverImage: entry.coverImage ?? "",
		role: entry.role,
		roleEn: entry.roleEn ?? "",
		department: entry.department ?? "",
		departmentEn: entry.departmentEn ?? "",
		location: entry.location ?? "",
		locationEn: entry.locationEn ?? "",
		startDate: entry.startDate,
		endDate: entry.endDate ?? "",
		summary: entry.summary ?? "",
		summaryEn: entry.summaryEn ?? "",
		highlights: entry.highlights.join("\n"),
		highlightsEn: (entry.highlightsEn ?? []).join("\n"),
		techStack: entry.techStack.join(", "),
		relatedProjectIds: entry.relatedProjectIds.join(", "),
		links: entry.links.map((link) => ({
			id: makeLinkRowId(),
			label: link.label,
			labelEn: link.labelEn ?? "",
			url: link.url,
		})),
		visible: entry.visible,
	};
}

function splitLines(value: string): string[] {
	return value
		.split(/\n+/)
		.map((item) => item.trim())
		.filter(Boolean);
}

function splitList(value: string): string[] {
	return value
		.split(/[,，\n]+/)
		.map((item) => item.trim())
		.filter(Boolean);
}

function categoryLabel(category: ExperienceCategory): string {
	if (category === "work") return "工作";
	if (category === "campus") return "校园";
	if (category === "github") return "GitHub";
	return "项目";
}

function typeLabel(type: ExperienceType | undefined): string | null {
	if (type === "full-time") return "全职";
	if (type === "internship") return "实习";
	if (type === "part-time") return "兼职";
	if (type === "contract") return "合同";
	return null;
}

function payloadFromForm(form: ExperienceFormState) {
	return {
		category: form.category,
		type: form.type || null,
		company: form.company,
		companyEn: form.companyEn,
		companyLogo: form.companyLogo,
		backgroundImage: form.backgroundImage,
		coverImage: form.coverImage,
		role: form.role,
		roleEn: form.roleEn,
		department: form.department,
		departmentEn: form.departmentEn,
		location: form.location,
		locationEn: form.locationEn,
		startDate: form.startDate,
		endDate: form.endDate,
		summary: form.summary,
		summaryEn: form.summaryEn,
		highlights: splitLines(form.highlights),
		highlightsEn: splitLines(form.highlightsEn),
		techStack: splitList(form.techStack),
		relatedProjectIds: splitList(form.relatedProjectIds),
		links: form.links
			.map((link) => ({
				label: link.label.trim(),
				labelEn: link.labelEn.trim(),
				url: link.url.trim(),
			}))
			.filter((link) => link.label && link.url),
		visible: form.visible,
	};
}

export function AdminExperiencePanel({
	initial,
}: {
	initial: ExperienceAdminView[];
}) {
	const router = useRouter();
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [working, setWorking] = useState<string | null>(null);
	const [dialogMode, setDialogMode] = useState<"create" | "edit" | null>(null);
	const [form, setForm] = useState<ExperienceFormState>(EMPTY_FORM);
	const [saving, setSaving] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<ExperienceAdminView | null>(
		null,
	);

	const sorted = [...initial].sort((a, b) => a.sortOrder - b.sortOrder);

	const updateForm = <K extends keyof ExperienceFormState>(
		key: K,
		value: ExperienceFormState[K],
	) => setForm((prev) => ({ ...prev, [key]: value }));

	const openCreate = () => {
		setForm(EMPTY_FORM);
		setDialogError(null);
		setDialogMode("create");
	};

	const openEdit = (entry: ExperienceAdminView) => {
		setForm(formFromExperience(entry));
		setDialogError(null);
		setDialogMode("edit");
	};

	const saveExperience = async () => {
		setSaving(true);
		setDialogError(null);
		setError(null);
		setNotice(null);
		try {
			const payload = payloadFromForm(form);
			if (dialogMode === "edit" && form.id) {
				await updateExperienceFn({
					data: { id: form.id, experience: payload },
				});
			} else {
				await createExperienceFn({ data: payload });
			}
			setDialogMode(null);
			setNotice("经历已保存");
			await router.invalidate();
		} catch (cause) {
			setDialogError(
				cause instanceof Error ? cause.message : "保存经历失败，请稍后重试",
			);
		} finally {
			setSaving(false);
		}
	};

	const moveExperience = async (index: number, direction: -1 | 1) => {
		const targetIndex = index + direction;
		if (targetIndex < 0 || targetIndex >= sorted.length) return;
		const ids = sorted.map((item) => item.id);
		const temp = ids[index];
		ids[index] = ids[targetIndex];
		ids[targetIndex] = temp;
		setWorking(`move:${sorted[index].id}`);
		setError(null);
		setNotice(null);
		try {
			await reorderExperiencesFn({ data: { ids } });
			await router.invalidate();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "调整顺序失败");
		} finally {
			setWorking(null);
		}
	};

	const confirmDelete = async () => {
		if (!deleteTarget) return;
		setWorking(`delete:${deleteTarget.id}`);
		setError(null);
		setNotice(null);
		try {
			await deleteExperienceFn({ data: { id: deleteTarget.id } });
			setDeleteTarget(null);
			setNotice("经历已删除");
			await router.invalidate();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : "删除经历失败");
		} finally {
			setWorking(null);
		}
	};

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
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h2 className="display-title text-lg font-bold text-(--ink)">
							经历管理
						</h2>
						<p className="mt-1 max-w-2xl text-xs leading-6 text-(--ink-soft)">
							管理关于页与经历页的工作 / 实习、校园、GitHub
							经历。作品集项目经历由「作品集」中的项目起止时间自动生成。
						</p>
					</div>
					<div className="flex items-center gap-3">
						<span className="font-mono text-xs text-(--ink-soft)">
							{sorted.length} 条
						</span>
						<Button type="button" size="sm" onClick={openCreate}>
							<Plus aria-hidden="true" />
							新增经历
						</Button>
					</div>
				</div>
			</Card>

			{sorted.length === 0 ? (
				<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
					暂无经历，点击「新增经历」开始添加。
				</Card>
			) : (
				<div className="space-y-3">
					{sorted.map((entry, index) => (
						<Card
							key={entry.id}
							className="island-shell hud-corners rounded-2xl p-4 md:p-5"
						>
							<div className="flex flex-col gap-4 md:flex-row md:items-center">
								<div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-(--chip-line) bg-(--chip-bg) p-1.5">
									{entry.companyLogo ? (
										<img
											src={entry.companyLogo}
											alt=""
											className="h-full w-full object-contain"
										/>
									) : (
										<span className="display-title text-base font-bold text-(--sakura)">
											{entry.company.slice(0, 1)}
										</span>
									)}
								</div>
								<div className="min-w-0 flex-1">
									<div className="flex flex-wrap items-center gap-2">
										<Badge
											variant="outline"
											className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--sakura)"
										>
											{categoryLabel(entry.category)}
										</Badge>
										{typeLabel(entry.type) && (
											<Badge
												variant="outline"
												className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)"
											>
												{typeLabel(entry.type)}
											</Badge>
										)}
										{!entry.visible && (
											<Badge
												variant="outline"
												className="border-amber-400/40 bg-amber-500/10 font-mono text-[0.62rem] text-amber-200"
											>
												已隐藏
											</Badge>
										)}
										<span className="font-mono text-[0.64rem] text-(--ink-soft)">
											#{entry.sortOrder + 1}
										</span>
									</div>
									<h2 className="display-title mt-2 text-base font-bold text-(--ink)">
										{entry.role} · {entry.company}
									</h2>
									<p className="mt-1 font-mono text-xs text-(--ink-soft)">
										{formatDateRange(entry)} · {entry.startDate}
										{entry.endDate ? ` — ${entry.endDate}` : " — 至今"}
									</p>
								</div>
								<div className="flex flex-wrap items-center gap-2 md:justify-end">
									<Button
										type="button"
										size="icon"
										variant="outline"
										aria-label="上移经历"
										title="上移"
										disabled={index === 0 || working !== null}
										onClick={() => void moveExperience(index, -1)}
									>
										<ArrowUp size={14} aria-hidden="true" />
									</Button>
									<Button
										type="button"
										size="icon"
										variant="outline"
										aria-label="下移经历"
										title="下移"
										disabled={index === sorted.length - 1 || working !== null}
										onClick={() => void moveExperience(index, 1)}
									>
										<ArrowDown size={14} aria-hidden="true" />
									</Button>
									<Button
										type="button"
										size="sm"
										variant="outline"
										onClick={() => openEdit(entry)}
									>
										<Pencil size={13} aria-hidden="true" />
										编辑
									</Button>
									<Button
										type="button"
										size="sm"
										variant="outline"
										className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
										onClick={() => setDeleteTarget(entry)}
									>
										<Trash2 size={13} aria-hidden="true" />
										删除
									</Button>
								</div>
							</div>
						</Card>
					))}
				</div>
			)}

			<Dialog
				open={dialogMode !== null}
				onOpenChange={(open) => {
					if (!open && !saving) setDialogMode(null);
				}}
			>
				<DialogContent className="max-h-[88vh] w-[min(94vw,52rem)] overflow-y-auto">
					<DialogTitle>
						{dialogMode === "edit" ? "编辑经历" : "新增经历"}
					</DialogTitle>
					<DialogDescription className="mt-1.5 leading-6">
						中英文字段用于对应语言页面；English 留空时会回退到中文。时间格式为
						YYYY-MM。
					</DialogDescription>
					<div className="mt-4 grid gap-3 md:grid-cols-2">
						<label className="block">
							<span className="island-kicker mb-1.5 block">分类</span>
							<select
								value={form.category}
								onChange={(event) =>
									updateForm(
										"category",
										event.target.value as ExperienceCategory,
									)
								}
								className={inputClass}
							>
								{CATEGORY_OPTIONS.map((option) => (
									<option key={option.value} value={option.value}>
										{option.label}
									</option>
								))}
							</select>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">类型</span>
							<select
								value={form.type}
								onChange={(event) =>
									updateForm("type", event.target.value as ExperienceType | "")
								}
								className={inputClass}
							>
								{TYPE_OPTIONS.map((option) => (
									<option key={option.value || "none"} value={option.value}>
										{option.label}
									</option>
								))}
							</select>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								公司 / 组织名称（中文）
							</span>
							<input
								value={form.company}
								onChange={(event) => updateForm("company", event.target.value)}
								placeholder="例如：腾讯"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								Company (English)
							</span>
							<input
								value={form.companyEn}
								onChange={(event) =>
									updateForm("companyEn", event.target.value)
								}
								placeholder="e.g. Tencent"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">角色（中文）</span>
							<input
								value={form.role}
								onChange={(event) => updateForm("role", event.target.value)}
								placeholder="例如：全栈开发实习生"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">Role (English)</span>
							<input
								value={form.roleEn}
								onChange={(event) => updateForm("roleEn", event.target.value)}
								placeholder="e.g. Full-stack Development Intern"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">部门（中文）</span>
							<input
								value={form.department}
								onChange={(event) =>
									updateForm("department", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								Department (English)
							</span>
							<input
								value={form.departmentEn}
								onChange={(event) =>
									updateForm("departmentEn", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">地点（中文）</span>
							<input
								value={form.location}
								onChange={(event) => updateForm("location", event.target.value)}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								Location (English)
							</span>
							<input
								value={form.locationEn}
								onChange={(event) =>
									updateForm("locationEn", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								开始时间（YYYY-MM）
							</span>
							<input
								value={form.startDate}
								onChange={(event) =>
									updateForm("startDate", event.target.value)
								}
								placeholder="2026-02"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								结束时间（YYYY-MM，留空表示至今）
							</span>
							<input
								value={form.endDate}
								onChange={(event) => updateForm("endDate", event.target.value)}
								placeholder="2026-09"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">公司 Logo URL</span>
							<input
								value={form.companyLogo}
								onChange={(event) =>
									updateForm("companyLogo", event.target.value)
								}
								placeholder="https://..."
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">卡片背景图 URL</span>
							<input
								value={form.backgroundImage}
								onChange={(event) =>
									updateForm("backgroundImage", event.target.value)
								}
								placeholder="https://..."
								className={inputClass}
							/>
						</label>
					</div>

					<div className="mt-4 grid gap-3 md:grid-cols-2">
						<label className="block">
							<span className="island-kicker mb-1.5 block">简介（中文）</span>
							<textarea
								rows={4}
								value={form.summary}
								onChange={(event) => updateForm("summary", event.target.value)}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								Summary (English)
							</span>
							<textarea
								rows={4}
								value={form.summaryEn}
								onChange={(event) =>
									updateForm("summaryEn", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								亮点（中文，每行一条）
							</span>
							<textarea
								rows={5}
								value={form.highlights}
								onChange={(event) =>
									updateForm("highlights", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								Highlights (English, one per line)
							</span>
							<textarea
								rows={5}
								value={form.highlightsEn}
								onChange={(event) =>
									updateForm("highlightsEn", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								技术栈（逗号或换行分隔）
							</span>
							<input
								value={form.techStack}
								onChange={(event) =>
									updateForm("techStack", event.target.value)
								}
								placeholder="React, Node.js, TypeScript"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								关联项目 ID（owner/repo，逗号分隔）
							</span>
							<input
								value={form.relatedProjectIds}
								onChange={(event) =>
									updateForm("relatedProjectIds", event.target.value)
								}
								placeholder="juwenzhang/DAM"
								className={inputClass}
							/>
						</label>
					</div>

					<div className="mt-4">
						<div className="flex items-center justify-between gap-2">
							<span className="island-kicker !mb-0">相关链接</span>
							<Button
								type="button"
								size="sm"
								variant="outline"
								onClick={() =>
									updateForm("links", [
										...form.links,
										{ id: makeLinkRowId(), label: "", labelEn: "", url: "" },
									])
								}
							>
								<Plus size={13} aria-hidden="true" />
								添加链接
							</Button>
						</div>
						<div className="mt-2 space-y-2">
							{form.links.map((link, index) => (
								<div
									key={link.id}
									className="grid gap-2 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1.4fr)_auto]"
								>
									<input
										value={link.label}
										onChange={(event) => {
											const next = [...form.links];
											next[index] = { ...link, label: event.target.value };
											updateForm("links", next);
										}}
										placeholder="名称"
										className={inputClass}
									/>
									<input
										value={link.labelEn}
										onChange={(event) => {
											const next = [...form.links];
											next[index] = { ...link, labelEn: event.target.value };
											updateForm("links", next);
										}}
										placeholder="Label (English)"
										className={inputClass}
									/>
									<input
										value={link.url}
										onChange={(event) => {
											const next = [...form.links];
											next[index] = { ...link, url: event.target.value };
											updateForm("links", next);
										}}
										placeholder="https://..."
										className={inputClass}
									/>
									<Button
										type="button"
										size="icon"
										variant="outline"
										aria-label="移除链接"
										onClick={() =>
											updateForm(
												"links",
												form.links.filter((_, i) => i !== index),
											)
										}
									>
										<Trash2 size={14} aria-hidden="true" />
									</Button>
								</div>
							))}
						</div>
					</div>

					<label className="mt-4 inline-flex items-center gap-2 text-sm text-(--ink)">
						<input
							type="checkbox"
							checked={form.visible}
							onChange={(event) => updateForm("visible", event.target.checked)}
							className="accent-(--sakura)"
						/>
						在站点公开展示
					</label>

					{dialogError && (
						<div className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
							{dialogError}
						</div>
					)}

					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={saving}
							onClick={() => setDialogMode(null)}
						>
							取消
						</Button>
						<Button
							type="button"
							disabled={saving}
							onClick={() => void saveExperience()}
						>
							{saving && (
								<Loader2
									size={14}
									className="animate-spin"
									aria-hidden="true"
								/>
							)}
							保存
						</Button>
					</div>
				</DialogContent>
			</Dialog>

			<Dialog
				open={Boolean(deleteTarget)}
				onOpenChange={(open) => {
					if (!open) setDeleteTarget(null);
				}}
			>
				<DialogContent>
					<DialogTitle>删除经历</DialogTitle>
					<DialogDescription className="mt-2 leading-7">
						确认删除「{deleteTarget?.role} · {deleteTarget?.company}
						」吗？该操作不可撤销。
					</DialogDescription>
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={() => setDeleteTarget(null)}
						>
							取消
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={Boolean(working)}
							onClick={() => void confirmDelete()}
						>
							{working?.startsWith("delete:") && (
								<Loader2
									size={14}
									className="animate-spin"
									aria-hidden="true"
								/>
							)}
							确认删除
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}
