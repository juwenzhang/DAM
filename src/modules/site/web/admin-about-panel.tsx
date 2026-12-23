import { useRouter } from "@tanstack/react-router";
import { Loader2, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { useM } from "#/lib/locale";
import type { ProjectSeed } from "#/modules/projects/domain/project";
import type {
	AboutLocalizedText,
	AboutSkillIcon,
	SiteAboutContent,
} from "#/modules/site/domain/about";
import { resetSiteAboutFn, updateSiteAboutFn } from "./functions";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

const SKILL_ICON_OPTIONS: AboutSkillIcon[] = [
	"layers",
	"server",
	"wrench",
	"sparkles",
];

let localCounter = 0;
function makeLocalId(prefix: string): string {
	localCounter += 1;
	return `${prefix}-${Date.now()}-${localCounter}`;
}

function splitItems(value: string): string[] {
	return value
		.split(/[,，\n]+/)
		.map((item) => item.trim())
		.filter(Boolean);
}

function LocalizedField({
	label,
	value,
	onChange,
	multiline = false,
	rows = 3,
}: {
	label: string;
	value: AboutLocalizedText;
	onChange: (value: AboutLocalizedText) => void;
	multiline?: boolean;
	rows?: number;
}) {
	const m = useM();
	const id = useId();
	return (
		<div>
			<span className="island-kicker mb-1.5 block">{label}</span>
			<div className="grid gap-3 md:grid-cols-2">
				<label htmlFor={`${id}-zh`} className="block">
					<span className="mb-1 block font-mono text-[0.64rem] text-(--ink-soft)">
						{m.site_about_zh_label()}
					</span>
					{multiline ? (
						<textarea
							id={`${id}-zh`}
							rows={rows}
							value={value.zh}
							onChange={(event) =>
								onChange({ ...value, zh: event.target.value })
							}
							className={inputClass}
						/>
					) : (
						<input
							id={`${id}-zh`}
							value={value.zh}
							onChange={(event) =>
								onChange({ ...value, zh: event.target.value })
							}
							className={inputClass}
						/>
					)}
				</label>
				<label htmlFor={`${id}-en`} className="block">
					<span className="mb-1 block font-mono text-[0.64rem] text-(--ink-soft)">
						{m.site_about_en_label()}
					</span>
					{multiline ? (
						<textarea
							id={`${id}-en`}
							rows={rows}
							value={value.en}
							onChange={(event) =>
								onChange({ ...value, en: event.target.value })
							}
							className={inputClass}
						/>
					) : (
						<input
							id={`${id}-en`}
							value={value.en}
							onChange={(event) =>
								onChange({ ...value, en: event.target.value })
							}
							className={inputClass}
						/>
					)}
				</label>
			</div>
		</div>
	);
}

interface SkillRow {
	id: string;
	key: string;
	icon: AboutSkillIcon;
	title: AboutLocalizedText;
	itemsZh: string;
	itemsEn: string;
}

interface FaqRow {
	id: string;
	question: AboutLocalizedText;
	answer: AboutLocalizedText;
}

interface InterestRow extends AboutLocalizedText {
	id: string;
}

export function AdminAboutPanel({
	initial,
	projects,
}: {
	initial: SiteAboutContent;
	projects: ProjectSeed[];
}) {
	const m = useM();
	const router = useRouter();
	const [copy, setCopy] = useState({
		sub: initial.sub,
		role: initial.role,
		summary2: initial.summary2,
		summary3: initial.summary3,
		contactNote: initial.contactNote,
		reposValue: initial.reposValue,
	});
	const [interests, setInterests] = useState<InterestRow[]>(() =>
		initial.interests.map((item, index) => ({
			...item,
			id: `interest-${index}`,
		})),
	);
	const [skillGroups, setSkillGroups] = useState<SkillRow[]>(() =>
		initial.skillGroups.map((group, index) => ({
			id: `skill-${index}`,
			key: group.key || `group-${index + 1}`,
			icon: group.icon,
			title: group.title,
			itemsZh: group.itemsZh.join(", "),
			itemsEn: group.itemsEn.join(", "),
		})),
	);
	const [featuredProjects, setFeaturedProjects] = useState<string[]>(
		initial.featuredProjects,
	);
	const [faq, setFaq] = useState<FaqRow[]>(() =>
		initial.faq.map((item, index) => ({
			id: `faq-${index}`,
			question: item.question,
			answer: item.answer,
		})),
	);
	const [saving, setSaving] = useState(false);
	const [resetting, setResetting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const applyAbout = (about: SiteAboutContent) => {
		setCopy({
			sub: about.sub,
			role: about.role,
			summary2: about.summary2,
			summary3: about.summary3,
			contactNote: about.contactNote,
			reposValue: about.reposValue,
		});
		setInterests(
			about.interests.map((item, index) => ({
				...item,
				id: `interest-${index}`,
			})),
		);
		setSkillGroups(
			about.skillGroups.map((group, index) => ({
				id: `skill-${index}`,
				key: group.key || `group-${index + 1}`,
				icon: group.icon,
				title: group.title,
				itemsZh: group.itemsZh.join(", "),
				itemsEn: group.itemsEn.join(", "),
			})),
		);
		setFeaturedProjects(about.featuredProjects);
		setFaq(
			about.faq.map((item, index) => ({
				id: `faq-${index}`,
				question: item.question,
				answer: item.answer,
			})),
		);
	};

	const save = async () => {
		setSaving(true);
		setError(null);
		setNotice(null);
		try {
			const saved = await updateSiteAboutFn({
				data: {
					...copy,
					interests: interests.map((item) => ({
						zh: item.zh.trim(),
						en: item.en.trim(),
					})),
					skillGroups: skillGroups.map((group) => ({
						key: group.key,
						icon: group.icon,
						title: {
							zh: group.title.zh.trim(),
							en: group.title.en.trim(),
						},
						itemsZh: splitItems(group.itemsZh),
						itemsEn: splitItems(group.itemsEn),
					})),
					featuredProjects,
					faq: faq.map((item) => ({
						question: {
							zh: item.question.zh.trim(),
							en: item.question.en.trim(),
						},
						answer: {
							zh: item.answer.zh.trim(),
							en: item.answer.en.trim(),
						},
					})),
				},
			});
			applyAbout(saved);
			setNotice(m.site_about_saved());
			await router.invalidate();
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.site_about_save_error(),
			);
		} finally {
			setSaving(false);
		}
	};

	const reset = async () => {
		setResetting(true);
		setError(null);
		setNotice(null);
		try {
			const saved = await resetSiteAboutFn();
			applyAbout(saved);
			setNotice(m.site_about_reset_done());
			await router.invalidate();
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.site_about_save_error(),
			);
		} finally {
			setResetting(false);
		}
	};

	const orderedProjects = [...projects].sort((a, b) => {
		const aIndex = featuredProjects.indexOf(`${a.owner}/${a.repo}`);
		const bIndex = featuredProjects.indexOf(`${b.owner}/${b.repo}`);
		if (aIndex === -1 && bIndex === -1) return 0;
		if (aIndex === -1) return 1;
		if (bIndex === -1) return -1;
		return aIndex - bIndex;
	});

	const toggleFeatured = (key: string) => {
		setFeaturedProjects((prev) =>
			prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
		);
	};

	return (
		<div className="space-y-5">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<p className="text-sm leading-7 text-(--ink-soft)">
					{m.site_about_localized_hint()}
				</p>
				<div className="flex flex-wrap gap-2">
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={reset}
						disabled={resetting || saving}
					>
						{resetting ? (
							<Loader2 size={14} className="animate-spin" aria-hidden="true" />
						) : (
							<RefreshCw size={14} aria-hidden="true" />
						)}
						{resetting ? m.site_about_resetting() : m.site_about_reset()}
					</Button>
					<Button
						type="button"
						size="sm"
						onClick={save}
						disabled={saving || resetting}
					>
						{saving ? (
							<Loader2 size={14} className="animate-spin" aria-hidden="true" />
						) : (
							<Save size={14} aria-hidden="true" />
						)}
						{saving ? m.site_about_saving() : m.site_about_save()}
					</Button>
				</div>
			</div>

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
				<h2 className="island-kicker !mb-0">{m.site_about_section_basic()}</h2>
				<div className="mt-4 space-y-4">
					<LocalizedField
						label={m.site_about_sub_label()}
						value={copy.sub}
						onChange={(sub) => setCopy((prev) => ({ ...prev, sub }))}
					/>
					<LocalizedField
						label={m.site_about_role_label()}
						value={copy.role}
						onChange={(role) => setCopy((prev) => ({ ...prev, role }))}
					/>
					<LocalizedField
						label={m.site_about_summary2_label()}
						value={copy.summary2}
						multiline
						onChange={(summary2) => setCopy((prev) => ({ ...prev, summary2 }))}
					/>
					<LocalizedField
						label={m.site_about_summary3_label()}
						value={copy.summary3}
						multiline
						onChange={(summary3) => setCopy((prev) => ({ ...prev, summary3 }))}
					/>
					<LocalizedField
						label={m.site_about_contact_note_label()}
						value={copy.contactNote}
						multiline
						rows={2}
						onChange={(contactNote) =>
							setCopy((prev) => ({ ...prev, contactNote }))
						}
					/>
					<label className="block max-w-xs">
						<span className="island-kicker mb-1.5 block">
							{m.site_about_repos_value_label()}
						</span>
						<input
							value={copy.reposValue}
							onChange={(event) =>
								setCopy((prev) => ({
									...prev,
									reposValue: event.target.value,
								}))
							}
							className={inputClass}
						/>
					</label>
				</div>
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<h2 className="island-kicker !mb-0">
						{m.site_about_section_interests()}
					</h2>
					<Button
						type="button"
						variant="outline"
						size="xs"
						onClick={() =>
							setInterests((prev) => [
								...prev,
								{ id: makeLocalId("interest"), zh: "", en: "" },
							])
						}
					>
						<Plus size={12} aria-hidden="true" />
						{m.site_about_add_interest()}
					</Button>
				</div>
				<div className="mt-4 space-y-2">
					{interests.map((item, index) => (
						<div
							key={item.id}
							className="grid gap-2 md:grid-cols-[1fr_1fr_auto]"
						>
							<input
								value={item.zh}
								onChange={(event) =>
									setInterests((prev) =>
										prev.map((row, rowIndex) =>
											rowIndex === index
												? { ...row, zh: event.target.value }
												: row,
										),
									)
								}
								placeholder={m.site_about_interest_placeholder()}
								aria-label={`${m.site_about_zh_label()} ${index + 1}`}
								className={inputClass}
							/>
							<input
								value={item.en}
								onChange={(event) =>
									setInterests((prev) =>
										prev.map((row, rowIndex) =>
											rowIndex === index
												? { ...row, en: event.target.value }
												: row,
										),
									)
								}
								placeholder={m.site_about_interest_placeholder()}
								aria-label={`${m.site_about_en_label()} ${index + 1}`}
								className={inputClass}
							/>
							<Button
								type="button"
								variant="ghost"
								size="icon"
								aria-label={m.site_about_remove()}
								onClick={() =>
									setInterests((prev) =>
										prev.filter((row) => row.id !== item.id),
									)
								}
							>
								<Trash2 size={14} aria-hidden="true" />
							</Button>
						</div>
					))}
				</div>
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h2 className="island-kicker !mb-0">
							{m.site_about_section_skills()}
						</h2>
						<p className="mt-1 text-xs text-(--ink-soft)">
							{m.site_about_skill_key_hint()}
						</p>
					</div>
					<Button
						type="button"
						variant="outline"
						size="xs"
						onClick={() =>
							setSkillGroups((prev) => [
								...prev,
								{
									id: makeLocalId("skill"),
									key: `group-${Date.now()}`,
									icon: "layers",
									title: { zh: "", en: "" },
									itemsZh: "",
									itemsEn: "",
								},
							])
						}
					>
						<Plus size={12} aria-hidden="true" />
						{m.site_about_add_skill()}
					</Button>
				</div>
				<div className="mt-4 space-y-4">
					{skillGroups.map((group, index) => (
						<div
							key={group.id}
							className="rounded-2xl border border-(--line) bg-(--chip-bg)/40 p-4"
						>
							<div className="flex flex-wrap items-end gap-3">
								<label className="block w-full max-w-[12rem]">
									<span className="island-kicker mb-1.5 block">
										{m.site_about_skill_icon_label()}
									</span>
									<select
										value={group.icon}
										onChange={(event) =>
											setSkillGroups((prev) =>
												prev.map((row, rowIndex) =>
													rowIndex === index
														? {
																...row,
																icon: event.target.value as AboutSkillIcon,
															}
														: row,
												),
											)
										}
										className={inputClass}
									>
										{SKILL_ICON_OPTIONS.map((icon) => (
											<option key={icon} value={icon}>
												{icon === "layers"
													? m.site_about_skill_icon_layers()
													: icon === "server"
														? m.site_about_skill_icon_server()
														: icon === "wrench"
															? m.site_about_skill_icon_wrench()
															: m.site_about_skill_icon_sparkles()}
											</option>
										))}
									</select>
								</label>
								<div className="min-w-0 flex-1">
									<LocalizedField
										label={m.site_about_skill_title_label()}
										value={group.title}
										onChange={(title) =>
											setSkillGroups((prev) =>
												prev.map((row, rowIndex) =>
													rowIndex === index ? { ...row, title } : row,
												),
											)
										}
									/>
								</div>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									aria-label={m.site_about_remove()}
									onClick={() =>
										setSkillGroups((prev) =>
											prev.filter((row) => row.id !== group.id),
										)
									}
								>
									<Trash2 size={14} aria-hidden="true" />
								</Button>
							</div>
							<div className="mt-3 grid gap-3 md:grid-cols-2">
								<label className="block">
									<span className="mb-1 block font-mono text-[0.64rem] text-(--ink-soft)">
										{m.site_about_skill_items_zh_label()}
									</span>
									<textarea
										rows={2}
										value={group.itemsZh}
										onChange={(event) =>
											setSkillGroups((prev) =>
												prev.map((row, rowIndex) =>
													rowIndex === index
														? { ...row, itemsZh: event.target.value }
														: row,
												),
											)
										}
										className={inputClass}
									/>
								</label>
								<label className="block">
									<span className="mb-1 block font-mono text-[0.64rem] text-(--ink-soft)">
										{m.site_about_skill_items_en_label()}
									</span>
									<textarea
										rows={2}
										value={group.itemsEn}
										onChange={(event) =>
											setSkillGroups((prev) =>
												prev.map((row, rowIndex) =>
													rowIndex === index
														? { ...row, itemsEn: event.target.value }
														: row,
												),
											)
										}
										className={inputClass}
									/>
								</label>
							</div>
						</div>
					))}
				</div>
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<h2 className="island-kicker !mb-0">
					{m.site_about_section_featured()}
				</h2>
				<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
					{m.site_about_featured_desc()}
				</p>
				{projects.length === 0 ? (
					<p className="mt-4 text-sm text-(--ink-soft)">
						{m.site_about_featured_empty()}
					</p>
				) : (
					<div className="mt-4 grid gap-2 sm:grid-cols-2">
						{orderedProjects.map((project) => {
							const key = `${project.owner}/${project.repo}`;
							const checked = featuredProjects.includes(key);
							return (
								<label
									key={key}
									className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors ${
										checked
											? "border-(--sakura)/50 bg-(--sakura)/10"
											: "border-(--line) bg-(--chip-bg)/40"
									}`}
								>
									<input
										type="checkbox"
										checked={checked}
										onChange={() => toggleFeatured(key)}
										className="mt-1 accent-(--sakura)"
									/>
									<span className="min-w-0">
										<span className="block truncate font-medium text-(--ink)">
											{project.title || project.repo}
										</span>
										<span className="mt-0.5 block truncate font-mono text-[0.66rem] text-(--ink-soft)">
											{key}
										</span>
									</span>
								</label>
							);
						})}
					</div>
				)}
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<div>
						<h2 className="island-kicker !mb-0">
							{m.site_about_section_faq()}
						</h2>
						<p className="mt-1 text-xs leading-6 text-(--ink-soft)">
							{m.site_about_faq_desc()}
						</p>
					</div>
					<Button
						type="button"
						variant="outline"
						size="xs"
						onClick={() =>
							setFaq((prev) => [
								...prev,
								{
									id: makeLocalId("faq"),
									question: { zh: "", en: "" },
									answer: { zh: "", en: "" },
								},
							])
						}
					>
						<Plus size={12} aria-hidden="true" />
						{m.site_about_add_faq()}
					</Button>
				</div>
				<div className="mt-4 space-y-3">
					{faq.map((item, index) => (
						<div
							key={item.id}
							className="rounded-2xl border border-(--line) bg-(--chip-bg)/40 p-4"
						>
							<div className="flex items-start justify-between gap-3">
								<div className="min-w-0 flex-1 space-y-3">
									<LocalizedField
										label={m.site_about_faq_question_label()}
										value={item.question}
										onChange={(question) =>
											setFaq((prev) =>
												prev.map((row, rowIndex) =>
													rowIndex === index ? { ...row, question } : row,
												),
											)
										}
									/>
									<LocalizedField
										label={m.site_about_faq_answer_label()}
										value={item.answer}
										multiline
										rows={2}
										onChange={(answer) =>
											setFaq((prev) =>
												prev.map((row, rowIndex) =>
													rowIndex === index ? { ...row, answer } : row,
												),
											)
										}
									/>
								</div>
								<Button
									type="button"
									variant="ghost"
									size="icon"
									aria-label={m.site_about_remove()}
									onClick={() =>
										setFaq((prev) => prev.filter((row) => row.id !== item.id))
									}
								>
									<Trash2 size={14} aria-hidden="true" />
								</Button>
							</div>
						</div>
					))}
				</div>
			</Card>
		</div>
	);
}
