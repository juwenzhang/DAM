import { useRouter } from "@tanstack/react-router";
import {
	ArrowDown,
	ArrowUp,
	Loader2,
	Pencil,
	Plus,
	Save,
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
import type { ProjectStatus } from "#/data/projects";
import { useM } from "#/lib/locale";
import type { ProjectAdminView } from "./content.server";
import {
	createProjectFn,
	deleteProjectFn,
	reorderProjectsFn,
	updateProjectFn,
} from "./functions";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

interface ProjectFormState {
	id?: string;
	owner: string;
	repo: string;
	title: string;
	description: string;
	descriptionEn: string;
	coverImage: string;
	status: ProjectStatus;
	techStack: string;
	techStackEn: string;
	starSituation: string;
	starTask: string;
	starAction: string;
	starResult: string;
	featured: boolean;
	visible: boolean;
}

const EMPTY_FORM: ProjectFormState = {
	owner: "juwenzhang",
	repo: "",
	title: "",
	description: "",
	descriptionEn: "",
	coverImage: "",
	status: "building",
	techStack: "",
	techStackEn: "",
	starSituation: "",
	starTask: "",
	starAction: "",
	starResult: "",
	featured: true,
	visible: true,
};

function formFromProject(project: ProjectAdminView): ProjectFormState {
	return {
		id: project.id,
		owner: project.owner,
		repo: project.repo,
		title: project.title,
		description: project.description,
		descriptionEn: project.descriptionEn,
		coverImage: project.coverImage,
		status: project.status,
		techStack: project.techStack.join(", "),
		techStackEn: project.techStackEn.join(", "),
		starSituation: project.star.situation,
		starTask: project.star.task,
		starAction: project.star.action,
		starResult: project.star.result,
		featured: project.featured,
		visible: project.visible,
	};
}

function splitList(value: string): string[] {
	return value
		.split(/[,，\n]+/)
		.map((item) => item.trim())
		.filter(Boolean);
}

function payloadFromForm(form: ProjectFormState) {
	return {
		owner: form.owner,
		repo: form.repo,
		title: form.title,
		description: form.description,
		descriptionEn: form.descriptionEn,
		coverImage: form.coverImage,
		status: form.status,
		techStack: splitList(form.techStack),
		techStackEn: splitList(form.techStackEn),
		star: {
			situation: form.starSituation,
			task: form.starTask,
			action: form.starAction,
			result: form.starResult,
		},
		featured: form.featured,
		visible: form.visible,
	};
}

function statusLabel(
	status: ProjectStatus,
	m: ReturnType<typeof useM>,
): string {
	if (status === "maintaining") return m.projects_status_maintaining();
	if (status === "archived") return m.projects_status_archived();
	return m.projects_status_building();
}

export function AdminProjectsPanel({
	initial,
}: {
	initial: ProjectAdminView[];
}) {
	const m = useM();
	const router = useRouter();
	const [notice, setNotice] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [working, setWorking] = useState<string | null>(null);
	const [dialogMode, setDialogMode] = useState<"create" | "edit" | null>(null);
	const [form, setForm] = useState<ProjectFormState>(EMPTY_FORM);
	const [saving, setSaving] = useState(false);
	const [dialogError, setDialogError] = useState<string | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<ProjectAdminView | null>(
		null,
	);

	const sorted = [...initial].sort((a, b) => a.sortOrder - b.sortOrder);

	const openCreate = () => {
		setForm(EMPTY_FORM);
		setDialogError(null);
		setDialogMode("create");
	};

	const openEdit = (project: ProjectAdminView) => {
		setForm(formFromProject(project));
		setDialogError(null);
		setDialogMode("edit");
	};

	const saveProject = async () => {
		setSaving(true);
		setDialogError(null);
		setError(null);
		setNotice(null);
		try {
			const payload = payloadFromForm(form);
			if (dialogMode === "edit" && form.id) {
				await updateProjectFn({ data: { id: form.id, project: payload } });
			} else {
				await createProjectFn({ data: payload });
			}
			setDialogMode(null);
			setNotice(m.site_projects_saved());
			await router.invalidate();
		} catch (cause) {
			setDialogError(
				cause instanceof Error
					? cause.message
					: m.site_projects_action_failed(),
			);
		} finally {
			setSaving(false);
		}
	};

	const moveProject = async (index: number, direction: -1 | 1) => {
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
			await reorderProjectsFn({ data: { ids } });
			await router.invalidate();
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: m.site_projects_action_failed(),
			);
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
			await deleteProjectFn({ data: { id: deleteTarget.id } });
			setDeleteTarget(null);
			setNotice(m.site_projects_deleted());
			await router.invalidate();
		} catch (cause) {
			setError(
				cause instanceof Error
					? cause.message
					: m.site_projects_action_failed(),
			);
		} finally {
			setWorking(null);
		}
	};

	const updateForm = <K extends keyof ProjectFormState>(
		key: K,
		value: ProjectFormState[K],
	) => {
		setForm((prev) => ({ ...prev, [key]: value }));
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
					<p className="max-w-2xl text-sm leading-7 text-(--ink-soft)">
						{m.site_projects_desc()}
					</p>
					<div className="flex items-center gap-3">
						<span className="font-mono text-xs text-(--ink-soft)">
							{m.site_projects_count({ count: `${sorted.length}` })}
						</span>
						<Button type="button" size="sm" onClick={openCreate}>
							<Plus aria-hidden="true" />
							{m.site_projects_new()}
						</Button>
					</div>
				</div>
			</Card>

			{sorted.length === 0 ? (
				<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
					{m.site_projects_empty()}
				</Card>
			) : (
				<div className="space-y-3">
					{sorted.map((project, index) => (
						<Card
							key={project.id}
							className="island-shell hud-corners rounded-2xl p-4 md:p-5"
						>
							<div className="flex flex-col gap-4 md:flex-row md:items-center">
								{project.coverImage ? (
									<img
										src={project.coverImage}
										alt=""
										loading="lazy"
										className="aspect-[1200/630] w-full rounded-xl border border-(--line) object-cover md:w-40 md:shrink-0"
									/>
								) : (
									<div className="flex aspect-[1200/630] w-full items-center justify-center rounded-xl border border-dashed border-(--line) bg-(--chip-bg) font-mono text-[0.68rem] text-(--ink-soft) md:w-40 md:shrink-0">
										{project.repo}
									</div>
								)}
								<div className="min-w-0 flex-1">
									<div className="flex flex-wrap items-center gap-2">
										<Badge
											variant="outline"
											className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)"
										>
											{project.owner}/{project.repo}
										</Badge>
										<Badge
											variant="outline"
											className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--sakura)"
										>
											{statusLabel(project.status, m)}
										</Badge>
										{project.featured && (
											<Badge
												variant="outline"
												className="border-(--sakura)/40 bg-(--sakura)/10 font-mono text-[0.62rem] text-(--sakura)"
											>
												{m.site_projects_featured()}
											</Badge>
										)}
										{!project.visible && (
											<Badge
												variant="outline"
												className="border-amber-400/40 bg-amber-500/10 font-mono text-[0.62rem] text-amber-200"
											>
												{m.site_projects_hidden()}
											</Badge>
										)}
										<span className="font-mono text-[0.64rem] text-(--ink-soft)">
											#{project.sortOrder + 1}
										</span>
									</div>
									<h2 className="display-title mt-2 text-base font-bold text-(--ink)">
										{project.title || project.repo}
									</h2>
									{project.description && (
										<p className="mt-1 line-clamp-2 text-xs leading-6 text-(--ink-soft)">
											{project.description}
										</p>
									)}
									{project.techStack.length > 0 && (
										<div className="mt-2 flex flex-wrap gap-1.5">
											{project.techStack.map((tech) => (
												<Badge
													key={tech}
													variant="outline"
													className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)"
												>
													{tech}
												</Badge>
											))}
										</div>
									)}
								</div>
								<div className="flex flex-wrap items-center gap-2 md:justify-end">
									<Button
										type="button"
										size="icon"
										variant="outline"
										disabled={index === 0 || Boolean(working)}
										aria-label={m.site_projects_move_up()}
										title={m.site_projects_move_up()}
										onClick={() => void moveProject(index, -1)}
									>
										<ArrowUp size={14} aria-hidden="true" />
									</Button>
									<Button
										type="button"
										size="icon"
										variant="outline"
										disabled={index === sorted.length - 1 || Boolean(working)}
										aria-label={m.site_projects_move_down()}
										title={m.site_projects_move_down()}
										onClick={() => void moveProject(index, 1)}
									>
										<ArrowDown size={14} aria-hidden="true" />
									</Button>
									<Button
										type="button"
										size="sm"
										variant="outline"
										onClick={() => openEdit(project)}
									>
										<Pencil aria-hidden="true" />
										{m.blog_manage_edit()}
									</Button>
									<Button
										type="button"
										size="sm"
										variant="outline"
										className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
										onClick={() => setDeleteTarget(project)}
									>
										<Trash2 aria-hidden="true" />
										{m.blog_manage_delete()}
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
				<DialogContent className="max-h-[88vh] w-[min(94vw,46rem)] overflow-y-auto">
					<DialogTitle>
						{dialogMode === "edit"
							? m.site_projects_dialog_edit()
							: m.site_projects_dialog_create()}
					</DialogTitle>
					<DialogDescription className="mt-1.5 leading-6">
						{m.site_projects_dialog_desc()}
					</DialogDescription>
					<div className="mt-4 grid gap-3 md:grid-cols-2">
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_owner()}
							</span>
							<input
								value={form.owner}
								onChange={(event) => updateForm("owner", event.target.value)}
								placeholder="juwenzhang"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_repo()}
							</span>
							<input
								value={form.repo}
								onChange={(event) => updateForm("repo", event.target.value)}
								placeholder="DAM"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_title()}
							</span>
							<input
								value={form.title}
								onChange={(event) => updateForm("title", event.target.value)}
								placeholder={m.site_projects_title_placeholder()}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_status()}
							</span>
							<select
								value={form.status}
								onChange={(event) =>
									updateForm("status", event.target.value as ProjectStatus)
								}
								className={inputClass}
							>
								<option value="building">{m.projects_status_building()}</option>
								<option value="maintaining">
									{m.projects_status_maintaining()}
								</option>
								<option value="archived">{m.projects_status_archived()}</option>
							</select>
						</label>
						<label className="block md:col-span-2">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_cover()}
							</span>
							<input
								value={form.coverImage}
								onChange={(event) =>
									updateForm("coverImage", event.target.value)
								}
								placeholder="https://ik.imagekit.io/..."
								className={inputClass}
							/>
						</label>
						<label className="block md:col-span-2">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_description()}
							</span>
							<textarea
								rows={2}
								value={form.description}
								onChange={(event) =>
									updateForm("description", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block md:col-span-2">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_description_en()}
							</span>
							<textarea
								rows={2}
								value={form.descriptionEn}
								onChange={(event) =>
									updateForm("descriptionEn", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_tech_stack()}
							</span>
							<input
								value={form.techStack}
								onChange={(event) =>
									updateForm("techStack", event.target.value)
								}
								placeholder="TypeScript, React"
								className={inputClass}
							/>
						</label>
						<label className="block">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_tech_stack_en()}
							</span>
							<input
								value={form.techStackEn}
								onChange={(event) =>
									updateForm("techStackEn", event.target.value)
								}
								placeholder="TypeScript, React"
								className={inputClass}
							/>
						</label>
						<label className="block md:col-span-2">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_star_situation()}
							</span>
							<textarea
								rows={2}
								value={form.starSituation}
								onChange={(event) =>
									updateForm("starSituation", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block md:col-span-2">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_star_task()}
							</span>
							<textarea
								rows={2}
								value={form.starTask}
								onChange={(event) => updateForm("starTask", event.target.value)}
								className={inputClass}
							/>
						</label>
						<label className="block md:col-span-2">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_star_action()}
							</span>
							<textarea
								rows={2}
								value={form.starAction}
								onChange={(event) =>
									updateForm("starAction", event.target.value)
								}
								className={inputClass}
							/>
						</label>
						<label className="block md:col-span-2">
							<span className="island-kicker mb-1.5 block">
								{m.site_projects_star_result()}
							</span>
							<textarea
								rows={2}
								value={form.starResult}
								onChange={(event) =>
									updateForm("starResult", event.target.value)
								}
								className={inputClass}
							/>
						</label>
					</div>
					<div className="mt-4 flex flex-wrap items-center gap-4">
						<label className="inline-flex items-center gap-2 text-xs text-(--ink-soft)">
							<input
								type="checkbox"
								checked={form.featured}
								onChange={(event) =>
									updateForm("featured", event.target.checked)
								}
								className="accent-(--sakura)"
							/>
							{m.site_projects_featured_label()}
						</label>
						<label className="inline-flex items-center gap-2 text-xs text-(--ink-soft)">
							<input
								type="checkbox"
								checked={form.visible}
								onChange={(event) =>
									updateForm("visible", event.target.checked)
								}
								className="accent-(--sakura)"
							/>
							{m.site_projects_visible_label()}
						</label>
					</div>
					{dialogError && (
						<p className="mt-3 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
							{dialogError}
						</p>
					)}
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={saving}
							onClick={() => setDialogMode(null)}
						>
							{m.common_cancel()}
						</Button>
						<Button
							type="button"
							disabled={saving}
							onClick={() => void saveProject()}
						>
							{saving ? (
								<Loader2 className="animate-spin" aria-hidden="true" />
							) : (
								<Save aria-hidden="true" />
							)}
							{saving ? m.site_profile_saving() : m.site_projects_save()}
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
					<DialogTitle>{m.site_projects_delete_title()}</DialogTitle>
					<DialogDescription className="mt-2 leading-7">
						{m.site_projects_delete_desc({
							title:
								deleteTarget?.title ||
								`${deleteTarget?.owner ?? ""}/${deleteTarget?.repo ?? ""}`,
						})}
					</DialogDescription>
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							onClick={() => setDeleteTarget(null)}
						>
							{m.common_cancel()}
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={Boolean(working)}
							onClick={() => void confirmDelete()}
						>
							{working?.startsWith("delete:") && (
								<Loader2 className="animate-spin" aria-hidden="true" />
							)}
							{m.site_projects_delete_confirm()}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}
