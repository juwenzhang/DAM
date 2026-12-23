import { useRouter } from "@tanstack/react-router";
import { Loader2, Plus, RefreshCw, Save, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { useM } from "#/lib/locale";
import type { SiteProfileData, TechLogo } from "#/modules/site/domain/profile";
import { resetSiteProfileFn, updateSiteProfileFn } from "./functions";

const inputClass =
	"w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)";

function Field({
	label,
	value,
	onChange,
	placeholder,
}: {
	label: string;
	value: string;
	onChange: (value: string) => void;
	placeholder?: string;
}) {
	return (
		<label className="block">
			<span className="island-kicker mb-1.5 block">{label}</span>
			<input
				value={value}
				onChange={(event) => onChange(event.target.value)}
				placeholder={placeholder}
				className={inputClass}
			/>
		</label>
	);
}

export function AdminProfilePanel({ initial }: { initial: SiteProfileData }) {
	const m = useM();
	const router = useRouter();
	const [profile, setProfile] = useState<SiteProfileData>(initial);
	const [emailsText, setEmailsText] = useState(initial.emails.join(", "));
	const [techStackText, setTechStackText] = useState(
		initial.techStack.join(", "),
	);
	const [techLogos, setTechLogos] = useState<TechLogo[]>(initial.techLogos);
	const [saving, setSaving] = useState(false);
	const [resetting, setResetting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	const setField = (key: keyof SiteProfileData, value: string) => {
		setProfile((prev) => ({ ...prev, [key]: value }));
	};

	const save = async () => {
		setSaving(true);
		setError(null);
		setNotice(null);
		try {
			const saved = await updateSiteProfileFn({
				data: {
					...profile,
					emails: emailsText
						.split(/[,，\s]+/)
						.map((item) => item.trim())
						.filter(Boolean),
					techStack: techStackText
						.split(/[,，\n]+/)
						.map((item) => item.trim())
						.filter(Boolean),
					techLogos: techLogos
						.map((item) => ({
							name: item.name.trim(),
							slug: item.slug.trim().toLowerCase(),
						}))
						.filter((item) => item.name && item.slug),
				},
			});
			setProfile(saved);
			setEmailsText(saved.emails.join(", "));
			setTechStackText(saved.techStack.join(", "));
			setTechLogos(saved.techLogos);
			setNotice(m.site_profile_saved());
			await router.invalidate();
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.site_profile_save_error(),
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
			const saved = await resetSiteProfileFn();
			setProfile(saved);
			setEmailsText(saved.emails.join(", "));
			setTechStackText(saved.techStack.join(", "));
			setTechLogos(saved.techLogos);
			setNotice(m.site_profile_reset_done());
			await router.invalidate();
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.site_profile_save_error(),
			);
		} finally {
			setResetting(false);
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
				<p className="text-sm leading-7 text-(--ink-soft)">
					{m.site_profile_desc()}
				</p>
				<div className="mt-4 grid gap-4 md:grid-cols-2">
					<Field
						label={m.site_profile_name()}
						value={profile.name}
						onChange={(value) => setField("name", value)}
					/>
					<Field
						label={m.site_profile_handle()}
						value={profile.handle}
						onChange={(value) => setField("handle", value)}
					/>
					<Field
						label={m.site_profile_school()}
						value={profile.school}
						onChange={(value) => setField("school", value)}
					/>
					<Field
						label={m.site_profile_school_en()}
						value={profile.schoolEn}
						onChange={(value) => setField("schoolEn", value)}
					/>
					<Field
						label={m.site_profile_birthday()}
						value={profile.birthday}
						onChange={(value) => setField("birthday", value)}
						placeholder="2006-05-13"
					/>
					<Field
						label={m.site_profile_focus()}
						value={profile.focus}
						onChange={(value) => setField("focus", value)}
					/>
					<Field
						label={m.site_profile_focus_en()}
						value={profile.focusEn}
						onChange={(value) => setField("focusEn", value)}
					/>
				</div>
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<h2 className="display-title text-lg font-bold text-(--ink)">
					{m.site_profile_contact_title()}
				</h2>
				<div className="mt-4 grid gap-4 md:grid-cols-2">
					<Field
						label={m.site_profile_github()}
						value={profile.github}
						onChange={(value) => setField("github", value)}
					/>
					<Field
						label={m.site_profile_twitter()}
						value={profile.twitter}
						onChange={(value) => setField("twitter", value)}
					/>
					<Field
						label={m.site_profile_juejin()}
						value={profile.juejin}
						onChange={(value) => setField("juejin", value)}
					/>
					<Field
						label={m.site_profile_qq()}
						value={profile.qq}
						onChange={(value) => setField("qq", value)}
					/>
					<Field
						label={m.site_profile_wechat()}
						value={profile.wechat}
						onChange={(value) => setField("wechat", value)}
					/>
					<Field
						label={m.site_profile_emails()}
						value={emailsText}
						onChange={setEmailsText}
						placeholder="a@example.com, b@example.com"
					/>
				</div>
				<p className="mt-2 text-[0.68rem] leading-5 text-(--ink-soft)">
					{m.site_profile_emails_hint()}
				</p>
			</Card>

			<Card className="island-shell hud-corners rounded-2xl p-5 md:p-6">
				<h2 className="display-title text-lg font-bold text-(--ink)">
					{m.site_profile_stack_title()}
				</h2>
				<label className="mt-4 block">
					<span className="island-kicker mb-1.5 block">
						{m.site_profile_tech_stack()}
					</span>
					<input
						value={techStackText}
						onChange={(event) => setTechStackText(event.target.value)}
						placeholder="Rust, TypeScript, React"
						className={inputClass}
					/>
					<span className="mt-1.5 block text-[0.68rem] leading-5 text-(--ink-soft)">
						{m.site_profile_tech_stack_hint()}
					</span>
				</label>

				<div className="mt-5">
					<div className="flex flex-wrap items-center justify-between gap-2">
						<span className="island-kicker !mb-0">
							{m.site_profile_tech_logos()}
						</span>
						<Button
							type="button"
							size="xs"
							variant="outline"
							onClick={() =>
								setTechLogos((prev) => [...prev, { name: "", slug: "" }])
							}
						>
							<Plus size={12} aria-hidden="true" />
							{m.site_profile_add_logo()}
						</Button>
					</div>
					<div className="mt-3 space-y-2">
						{techLogos.map((logo, index) => (
							<div
								key={`${logo.slug}-${logo.name}`}
								className="flex flex-wrap items-center gap-2"
							>
								<input
									value={logo.name}
									onChange={(event) =>
										setTechLogos((prev) =>
											prev.map((item, i) =>
												i === index
													? { ...item, name: event.target.value }
													: item,
											),
										)
									}
									placeholder={m.site_profile_logo_name()}
									className={`${inputClass} max-w-48`}
								/>
								<input
									value={logo.slug}
									onChange={(event) =>
										setTechLogos((prev) =>
											prev.map((item, i) =>
												i === index
													? { ...item, slug: event.target.value }
													: item,
											),
										)
									}
									placeholder={m.site_profile_logo_slug()}
									className={`${inputClass} max-w-56 font-mono`}
								/>
								<Button
									type="button"
									size="icon"
									variant="ghost"
									aria-label={m.site_profile_remove_logo()}
									onClick={() =>
										setTechLogos((prev) => prev.filter((_, i) => i !== index))
									}
								>
									<Trash2 size={14} aria-hidden="true" />
								</Button>
							</div>
						))}
					</div>
				</div>

				<div className="mt-5 flex flex-wrap items-center gap-2">
					<Button type="button" onClick={() => void save()} disabled={saving}>
						{saving ? (
							<Loader2 size={14} className="animate-spin" aria-hidden="true" />
						) : (
							<Save size={14} aria-hidden="true" />
						)}
						{saving ? m.site_profile_saving() : m.site_profile_save()}
					</Button>
					<Button
						type="button"
						variant="outline"
						onClick={() => void reset()}
						disabled={resetting}
					>
						{resetting ? (
							<Loader2 size={14} className="animate-spin" aria-hidden="true" />
						) : (
							<RefreshCw size={14} aria-hidden="true" />
						)}
						{m.site_profile_reset()}
					</Button>
				</div>
			</Card>
		</div>
	);
}
