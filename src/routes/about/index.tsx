import { useQuery } from "@tanstack/react-query";
import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import {
	ArrowRight,
	BookOpen,
	Briefcase,
	ExternalLink,
	FolderGit2,
	Github,
	GraduationCap,
	Layers,
	Mail,
	Server,
	Sparkles,
	Twitter,
	Wrench,
} from "lucide-react";
import { Ornament } from "#/components/decor";
import { StatStrip } from "#/components/layout/StatStrip";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { type Messages, useLocale, useM } from "#/lib/locale";
import {
	jsonLdBreadcrumb,
	jsonLdFaq,
	jsonLdPerson,
	jsonLdProfilePage,
	pageHead,
} from "#/lib/seo";
import {
	localizedPostDescription,
	localizedPostTitle,
} from "#/modules/blog/domain/post";
import {
	type ExperienceEntry,
	type ExperienceType,
	formatDateRange,
	localizeExperienceEntry,
} from "#/modules/experience/domain/experience";
import { getGithubProfile } from "#/modules/github/web/profile.functions";
import type {
	ProjectSeed,
	ProjectStatus,
} from "#/modules/projects/domain/project";
import type {
	AboutLocalizedText,
	AboutSkillIcon,
	SiteAboutContent,
} from "#/modules/site/domain/about";
import type { SiteProfileData } from "#/modules/site/domain/profile";
import {
	useSiteAbout,
	useSiteContent,
} from "#/modules/site/web/profile-context";
import {
	aboutFromMatches,
	experiencesFromMatches,
	profileFromMatches,
} from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";

function socialUrlLabel(url: string): string {
	try {
		const parsed = new URL(url);
		const host = parsed.hostname.replace(/^www\./i, "");
		const segment = parsed.pathname.replace(/^\/+|\/+$/g, "").split("/")[0];
		return segment ? `${host}/${segment}` : host;
	} catch {
		return url;
	}
}

import { getLocale } from "#/paraglide/runtime";

function getWorkEntries(experiences: ExperienceEntry[]): ExperienceEntry[] {
	return experiences.filter((entry) => entry.category === "work");
}

const SKILL_ICONS: Record<AboutSkillIcon, typeof Layers> = {
	layers: Layers,
	server: Server,
	wrench: Wrench,
	sparkles: Sparkles,
};

function pickLocalized(value: AboutLocalizedText, locale: string): string {
	return locale === "en" ? value.en || value.zh : value.zh || value.en;
}

function getFeaturedProjects(
	projects: ProjectSeed[],
	keys: string[],
): ProjectSeed[] {
	return keys
		.map((key) =>
			projects.find((project) => `${project.owner}/${project.repo}` === key),
		)
		.filter((project): project is ProjectSeed => Boolean(project));
}

type SectionHref = "/blog" | "/about/experience" | "/about/projects/github";

function getWorkTypeLabel(type: ExperienceType | undefined, t: Messages) {
	switch (type) {
		case "full-time":
			return t.experience_type_full_time();
		case "internship":
			return t.experience_type_internship();
		case "part-time":
			return t.experience_type_part_time();
		case "contract":
			return t.experience_type_contract();
		default:
			return null;
	}
}

function getProjectStatusLabel(status: ProjectStatus, t: Messages) {
	switch (status) {
		case "building":
			return t.projects_status_building();
		case "maintaining":
			return t.projects_status_maintaining();
		case "archived":
			return t.projects_status_archived();
	}
}

function getAboutFaq(
	t: Messages,
	locale: string,
	profile: SiteProfileData,
	workEntries: ExperienceEntry[] = [],
	about?: SiteAboutContent,
) {
	if (about && about.faq.length > 0) {
		return about.faq.map((item) => ({
			question: pickLocalized(item.question, locale),
			answer: pickLocalized(item.answer, locale),
		}));
	}
	const school = locale === "en" ? profile.schoolEn : profile.school;
	const focus = locale === "en" ? profile.focusEn : profile.focus;
	const separator = locale === "en" ? ", " : "、";
	const emailSeparator = locale === "en" ? " or " : " 或 ";
	const companies = workEntries
		.map((entry) => localizeExperienceEntry(entry, locale).company)
		.join(separator);

	return [
		{
			question: t.about_faq_q1(),
			answer: t.about_faq_a1({
				name: profile.name,
				handle: profile.handle,
				school,
				focus,
			}),
		},
		{
			question: t.about_faq_q2(),
			answer: t.about_faq_a2({
				stack: profile.techStack.join(separator),
			}),
		},
		{
			question: t.about_faq_q3(),
			answer: t.about_faq_a3({
				emails: profile.emails.join(emailSeparator),
				github: profile.github,
			}),
		},
		{
			question: t.about_faq_q4(),
			answer: t.about_faq_a4({ companies }),
		},
	] as const;
}

const aboutRouteApi = getRouteApi("/about");

export const Route = createFileRoute("/about/")({
	head: ({ matches }) => {
		const locale = getLocale();
		const profile = profileFromMatches(matches);
		const about = aboutFromMatches(matches);
		const faq = getAboutFaq(
			m,
			locale,
			profile,
			getWorkEntries(experiencesFromMatches(matches)),
			about,
		);
		return pageHead({
			title: m.about_meta_title(),
			description: m.about_meta_description(),
			path: "/about",
			type: "profile",
			jsonLd: [
				jsonLdProfilePage(profile),
				jsonLdPerson(profile),
				jsonLdFaq(
					faq.map((item) => ({
						question: item.question,
						answer: item.answer,
					})),
				),
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_about(), path: "/about" },
				]),
			],
		});
	},
	component: AboutPage,
});

function SectionHeading({
	id,
	kicker,
	title,
	action,
}: {
	id: string;
	kicker: string;
	title: string;
	action?: { to: SectionHref; label: string };
}) {
	return (
		<div className="flex flex-wrap items-end justify-between gap-3">
			<div>
				<p className="island-kicker">{kicker}</p>
				<h2
					id={id}
					className="display-title mt-2 text-2xl font-bold text-(--ink)"
				>
					{title}
				</h2>
			</div>
			{action && (
				<Link
					to={action.to}
					preload="intent"
					className="inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline transition-colors hover:text-(--blush)"
				>
					{action.label}
					<ArrowRight size={14} aria-hidden="true" />
				</Link>
			)}
		</div>
	);
}

function WorkEntryCard({ entry }: { entry: ExperienceEntry }) {
	const m = useM();
	const locale = useLocale();
	const localized = localizeExperienceEntry(entry, locale);
	const typeLabel = getWorkTypeLabel(localized.type, m);

	return (
		<Card className="feature-card island-shell hud-corners relative overflow-hidden rounded-2xl">
			{localized.backgroundImage && (
				<>
					<img
						src={localized.backgroundImage}
						alt=""
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-55 saturate-[0.85]"
					/>
					<div
						aria-hidden="true"
						className="pointer-events-none absolute inset-0 bg-[linear-gradient(110deg,color-mix(in_oklab,var(--void)_92%,transparent)_0%,color-mix(in_oklab,var(--void)_72%,transparent)_56%,color-mix(in_oklab,var(--void)_84%,transparent)_100%)]"
					/>
				</>
			)}
			<div className="relative p-5 md:p-6">
				<div className="flex flex-col gap-4 md:flex-row md:gap-5">
					<div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-(--sakura)/40 bg-white p-2 shadow-[0_0_22px_var(--sakura-glow)]">
						{localized.companyLogo ? (
							<img
								src={localized.companyLogo}
								alt={`${localized.company} logo`}
								className="h-full w-full object-contain"
							/>
						) : (
							<span
								className="display-title text-xl font-bold text-(--sakura)"
								aria-hidden="true"
							>
								{localized.company.slice(0, 1)}
							</span>
						)}
					</div>
					<div className="min-w-0 flex-1">
						<div className="flex flex-wrap items-start justify-between gap-3">
							<div>
								<h3 className="display-title text-lg font-bold text-(--ink) md:text-xl">
									{localized.role}
								</h3>
								<p className="mt-1 font-mono text-xs text-(--sakura)">
									{localized.company}
									{localized.department && ` · ${localized.department}`}
									{localized.location && ` · ${localized.location}`}
								</p>
							</div>
							<div className="flex flex-wrap items-center gap-2">
								{typeLabel && (
									<Badge
										variant="outline"
										className="border-transparent bg-(--sakura) font-mono text-[0.68rem] font-semibold tracking-[0.1em] text-(--primary-foreground) uppercase"
									>
										{typeLabel}
									</Badge>
								)}
								<span className="font-mono text-xs text-(--ink-soft)">
									{formatDateRange(localized, m.common_present())}
								</span>
							</div>
						</div>
						<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
							{localized.summary}
						</p>
						{localized.highlights.length > 0 && (
							<ul className="mt-4 space-y-2">
								{localized.highlights.map((highlight) => (
									<li
										key={highlight}
										className="flex gap-2 text-sm leading-7 text-(--ink-soft)"
									>
										<span className="text-(--sakura-deep)" aria-hidden="true">
											▸
										</span>
										<span>{highlight}</span>
									</li>
								))}
							</ul>
						)}
						<div className="mt-5 flex flex-wrap items-center gap-2 border-t border-(--sakura)/25 pt-4">
							{localized.techStack.map((tech) => (
								<Badge
									key={tech}
									variant="outline"
									className="border-(--sakura)/35 bg-(--chip-bg) font-mono text-[0.68rem] text-(--ink-soft)"
								>
									{tech}
								</Badge>
							))}
							{localized.links.map((link) => (
								<a
									key={link.url}
									href={link.url}
									target="_blank"
									rel="noopener noreferrer"
									className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
								>
									{link.label}
									<ExternalLink size={12} aria-hidden="true" />
								</a>
							))}
						</div>
					</div>
				</div>
			</div>
		</Card>
	);
}

function AboutPage() {
	const m = useM();
	const locale = useLocale();
	const { posts } = aboutRouteApi.useLoaderData();
	const { profile, projects, experiences } = useSiteContent();
	const about = useSiteAbout();
	const workEntries = getWorkEntries(experiences);
	const featuredProjects = getFeaturedProjects(
		projects,
		about.featuredProjects,
	);
	const school = locale === "en" ? profile.schoolEn : profile.school;
	const focus = locale === "en" ? profile.focusEn : profile.focus;
	const faq = getAboutFaq(m, locale, profile, workEntries, about);
	const marqueePosts = [
		...posts.map((post) => ({
			post,
			duplicate: false,
			key: `post-${post.slug}`,
		})),
		...posts.map((post) => ({
			post,
			duplicate: true,
			key: `clone-${post.slug}`,
		})),
	];

	const interests = about.interests
		.map((interest) => pickLocalized(interest, locale))
		.filter(Boolean);

	const githubProfileQuery = useQuery({
		queryKey: ["github", "profile"],
		queryFn: () => getGithubProfile(),
		staleTime: 1000 * 60 * 30,
		retry: 1,
	});
	const reposStat = githubProfileQuery.data
		? `${githubProfileQuery.data.publicRepos}`
		: about.reposValue || "—";

	const campusEntry = experiences.find((entry) => entry.category === "campus");
	const githubEntry = experiences.find((entry) => entry.category === "github");
	const campus = campusEntry
		? localizeExperienceEntry(campusEntry, locale)
		: null;
	const github = githubEntry
		? localizeExperienceEntry(githubEntry, locale)
		: null;

	const stats = [
		{
			label: m.about_stat_work(),
			value: `${workEntries.length}`,
			icon: "folder-client",
		},
		{
			label: m.about_stat_projects(),
			value: `${projects.length}`,
			icon: "folder-project",
		},
		{
			label: m.about_stat_repos(),
			value: reposStat,
			icon: "folder-github",
		},
		{
			label: m.about_stat_posts(),
			value: `${posts.length}`,
			icon: "folder-content",
		},
	];

	const skillGroups = about.skillGroups.map((group) => {
		const title = pickLocalized(group.title, locale) || group.key;
		const items =
			locale === "en"
				? group.itemsEn.length > 0
					? group.itemsEn
					: group.itemsZh
				: group.itemsZh.length > 0
					? group.itemsZh
					: group.itemsEn;
		return {
			key: group.key,
			title,
			icon: SKILL_ICONS[group.icon] ?? Layers,
			items,
		};
	});

	return (
		<div>
			<div
				className="rise-in mt-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_19rem]"
				style={{ animationDelay: "140ms" }}
			>
				<Card className="feature-card island-shell hud-corners rounded-2xl">
					<div className="p-6 md:p-8">
						<Badge
							variant="outline"
							className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.68rem] tracking-[0.12em] text-(--sakura) uppercase"
						>
							{m.about_resume_badge()}
						</Badge>
						<p className="mt-4 text-base leading-8 text-(--ink)">
							{m.about_intro({
								name: profile.name,
								handle: profile.handle,
								school,
								focus,
							})}
						</p>
						<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
							{pickLocalized(about.summary2, locale) || m.about_summary_2()}
						</p>
						<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
							{pickLocalized(about.summary3, locale) || m.about_summary_3()}
						</p>
						<div className="mt-5">
							<p className="font-mono text-[0.64rem] tracking-[0.16em] text-(--ink-soft) uppercase">
								{m.about_interests_label()}
							</p>
							<div className="mt-2 flex flex-wrap gap-2">
								{interests.map((interest) => (
									<Badge
										key={interest}
										variant="outline"
										className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.68rem] text-(--sakura)"
									>
										{interest}
									</Badge>
								))}
							</div>
						</div>
						<div className="mt-6 flex flex-wrap gap-3">
							<Button asChild size="sm">
								<Link to="/about/experience" preload="intent">
									<Briefcase aria-hidden="true" />
									{m.about_cta_experience()}
								</Link>
							</Button>
							<Button asChild variant="outline" size="sm">
								<Link to="/about/projects/github" preload="intent">
									<FolderGit2 aria-hidden="true" />
									{m.about_cta_projects()}
								</Link>
							</Button>
							<Button asChild variant="outline" size="sm">
								<a
									href={profile.github}
									target="_blank"
									rel="noopener noreferrer"
								>
									<Github aria-hidden="true" />
									{m.about_cta_github()}
								</a>
							</Button>
						</div>
					</div>
				</Card>

				<Card className="feature-card island-shell hud-corners rounded-2xl">
					<div className="p-6">
						<h2 className="island-kicker">{m.about_quick_heading()}</h2>
						<dl className="mt-4 space-y-4">
							<div>
								<dt className="font-mono text-[0.66rem] tracking-[0.14em] text-(--ink-soft) uppercase">
									{m.about_fact_school()}
								</dt>
								<dd className="mt-1 text-sm leading-6 text-(--ink)">
									{school}
								</dd>
							</div>
							<div>
								<dt className="font-mono text-[0.66rem] tracking-[0.14em] text-(--ink-soft) uppercase">
									{m.about_fact_focus()}
								</dt>
								<dd className="mt-1 text-sm leading-6 text-(--ink)">{focus}</dd>
							</div>
							<div>
								<dt className="font-mono text-[0.66rem] tracking-[0.14em] text-(--ink-soft) uppercase">
									{m.about_fact_role()}
								</dt>
								<dd className="mt-1 text-sm leading-6 text-(--ink)">
									{pickLocalized(about.role, locale) || m.about_role_value()}
								</dd>
							</div>
							<div>
								<dt className="font-mono text-[0.66rem] tracking-[0.14em] text-(--ink-soft) uppercase">
									{m.about_fact_birthday()}
								</dt>
								<dd className="mt-1 font-mono text-sm text-(--ink)">
									{profile.birthday}
								</dd>
							</div>
						</dl>
					</div>
				</Card>
			</div>

			<StatStrip items={stats} delay={180} className="mt-8" />

			<section aria-labelledby="about-work" className="rise-in mt-12">
				<SectionHeading
					id="about-work"
					kicker={m.about_work_kicker()}
					title={m.about_work_heading()}
					action={{
						to: "/about/experience",
						label: m.about_work_view_all(),
					}}
				/>
				<ol className="mt-5 space-y-4">
					{workEntries.map((entry) => (
						<li key={entry.id}>
							<WorkEntryCard entry={entry} />
						</li>
					))}
				</ol>
			</section>

			<section aria-labelledby="about-projects" className="rise-in mt-12">
				<SectionHeading
					id="about-projects"
					kicker={m.about_project_kicker()}
					title={m.about_project_heading()}
					action={{
						to: "/about/projects/github",
						label: m.about_project_view_all(),
					}}
				/>
				<ul className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
					{featuredProjects.map((project) => {
						const repo = `${project.owner}/${project.repo}`;
						const title = project.title ?? project.repo;
						const description =
							(locale === "en"
								? (project.descriptionEn ?? project.description)
								: project.description) ??
							m.about_project_fallback({ repo: project.repo });
						const techStack =
							locale === "en" && project.techStackEn
								? project.techStackEn
								: project.techStack;
						const repoUrl = `https://github.com/${repo}`;
						return (
							<li key={repo}>
								<Card className="feature-card island-shell hud-corners h-full rounded-2xl">
									<div className="flex h-full flex-col p-5">
										{project.coverImage ? (
											<a
												href={repoUrl}
												target="_blank"
												rel="noopener noreferrer"
												aria-label={`${title} · ${m.about_project_github()}`}
												className="group/frame relative mb-4 block aspect-[1200/630] overflow-hidden rounded-xl border border-(--line) bg-(--void-deep) no-underline"
											>
												<img
													src={project.coverImage}
													alt={`${title} cover`}
													width={1200}
													height={630}
													loading="eager"
													decoding="sync"
													className="h-full w-full object-cover transition-transform duration-500 group-hover/frame:scale-[1.04]"
												/>
												<span className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/0 opacity-0 transition-all duration-300 group-hover/frame:bg-black/45 group-hover/frame:opacity-100">
													<span className="inline-flex items-center gap-2 rounded-full border border-white/25 bg-black/65 px-3 py-1.5 font-mono text-[0.68rem] text-white backdrop-blur-sm">
														<Github size={13} aria-hidden="true" />
														{m.about_project_github()}
													</span>
												</span>
											</a>
										) : (
											<a
												href={repoUrl}
												target="_blank"
												rel="noopener noreferrer"
												aria-label={`${title} · ${m.about_project_github()}`}
												className="mb-4 flex aspect-[1200/630] flex-col items-center justify-center rounded-xl border border-(--line) bg-[radial-gradient(circle_at_28%_22%,var(--sakura-glow),transparent_58%),linear-gradient(135deg,var(--chip-bg),var(--void-deep))] no-underline"
											>
												<FolderGit2
													size={26}
													className="text-(--sakura)"
													aria-hidden="true"
												/>
												<p className="mt-2 font-mono text-[0.64rem] tracking-[0.08em] text-(--ink-soft) uppercase">
													{m.about_project_code_only()}
												</p>
											</a>
										)}
										<div className="flex items-start justify-between gap-3">
											<div className="flex min-w-0 items-center gap-2.5">
												<span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
													<FolderGit2 size={16} aria-hidden="true" />
												</span>
												<div className="min-w-0">
													<h3 className="display-title truncate text-base font-bold text-(--ink)">
														{title}
													</h3>
													<p className="mt-0.5 truncate font-mono text-[0.66rem] text-(--ink-soft)">
														{repo}
													</p>
												</div>
											</div>
											{project.status && (
												<Badge
													variant="outline"
													className="shrink-0 border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--sakura)"
												>
													{getProjectStatusLabel(project.status, m)}
												</Badge>
											)}
										</div>
										<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
											{description}
										</p>
										<div className="mt-4 flex flex-wrap gap-1.5">
											{techStack.map((tech) => (
												<Badge
													key={tech}
													variant="outline"
													className="border-(--line) font-mono text-[0.65rem] text-(--ink-soft)"
												>
													{tech}
												</Badge>
											))}
										</div>
										<a
											href={`https://github.com/${repo}`}
											target="_blank"
											rel="noopener noreferrer"
											className="mt-auto inline-flex items-center gap-1.5 pt-5 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
										>
											<Github size={13} aria-hidden="true" />
											{m.about_project_github()}
										</a>
									</div>
								</Card>
							</li>
						);
					})}
				</ul>
			</section>

			<Ornament />

			<section aria-labelledby="about-skills" className="rise-in">
				<SectionHeading
					id="about-skills"
					kicker={m.about_skills_kicker()}
					title={m.about_tech_heading()}
				/>
				<div className="mt-5 grid gap-4 md:grid-cols-2">
					{skillGroups.map(({ key, title, icon: Icon, items }) => (
						<Card
							key={key}
							className="feature-card island-shell hud-corners rounded-2xl"
						>
							<div className="p-5">
								<div className="flex items-center gap-2.5">
									<span className="flex h-9 w-9 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
										<Icon size={16} aria-hidden="true" />
									</span>
									<h3 className="text-sm font-semibold text-(--ink)">
										{title}
									</h3>
								</div>
								<div className="mt-4 flex flex-wrap gap-2">
									{items.map((tech) => (
										<Badge
											key={tech}
											variant="outline"
											className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.7rem] text-(--ink-soft)"
										>
											{tech}
										</Badge>
									))}
								</div>
							</div>
						</Card>
					))}
				</div>
			</section>

			<section aria-labelledby="about-education" className="rise-in mt-12">
				<SectionHeading
					id="about-education"
					kicker={m.about_education_kicker()}
					title={m.about_education_heading()}
				/>
				<div className="mt-5 grid gap-5 md:grid-cols-2">
					{campus && (
						<Card className="feature-card island-shell hud-corners rounded-2xl">
							<div className="p-6">
								<div className="flex items-center gap-2.5">
									<span className="flex h-10 w-10 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
										<GraduationCap size={18} aria-hidden="true" />
									</span>
									<div>
										<h3 className="display-title text-lg font-bold text-(--ink)">
											{school}
										</h3>
										<p className="mt-0.5 font-mono text-xs text-(--sakura)">
											{campus.role}
											{campus.department && ` · ${campus.department}`}
										</p>
									</div>
								</div>
								<p className="mt-4 font-mono text-xs text-(--ink-soft)">
									{formatDateRange(campus, m.common_present())}
								</p>
								<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
									{campus.summary}
								</p>
								{campus.highlights.length > 0 && (
									<ul className="mt-4 space-y-2">
										{campus.highlights.map((highlight) => (
											<li
												key={highlight}
												className="flex gap-2 text-sm leading-7 text-(--ink-soft)"
											>
												<span
													className="text-(--sakura-deep)"
													aria-hidden="true"
												>
													▸
												</span>
												<span>{highlight}</span>
											</li>
										))}
									</ul>
								)}
							</div>
						</Card>
					)}
					{github && (
						<Card className="feature-card island-shell hud-corners rounded-2xl">
							<div className="p-6">
								<div className="flex items-center gap-2.5">
									<span className="flex h-10 w-10 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
										<Github size={18} aria-hidden="true" />
									</span>
									<div>
										<h3 className="display-title text-lg font-bold text-(--ink)">
											{m.about_open_source_heading()}
										</h3>
										<p className="mt-0.5 font-mono text-xs text-(--sakura)">
											{github.role} · @{profile.handle}
										</p>
									</div>
								</div>
								<p className="mt-4 font-mono text-xs text-(--ink-soft)">
									{formatDateRange(github, m.common_present())}
								</p>
								<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
									{github.summary}
								</p>
								{github.highlights.length > 0 && (
									<ul className="mt-4 space-y-2">
										{github.highlights.map((highlight) => (
											<li
												key={highlight}
												className="flex gap-2 text-sm leading-7 text-(--ink-soft)"
											>
												<span
													className="text-(--sakura-deep)"
													aria-hidden="true"
												>
													▸
												</span>
												<span>{highlight}</span>
											</li>
										))}
									</ul>
								)}
								<div className="mt-5 flex flex-wrap items-center gap-2 border-t border-(--line) pt-4">
									{github.techStack.map((tech) => (
										<Badge
											key={tech}
											variant="outline"
											className="border-(--line) font-mono text-[0.68rem] text-(--ink-soft)"
										>
											{tech}
										</Badge>
									))}
									{github.links.map((link) => (
										<a
											key={link.url}
											href={link.url}
											target="_blank"
											rel="noopener noreferrer"
											className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
										>
											{link.label}
											<ExternalLink size={12} aria-hidden="true" />
										</a>
									))}
								</div>
							</div>
						</Card>
					)}
				</div>
			</section>

			<section aria-labelledby="about-writing" className="rise-in mt-12">
				<SectionHeading
					id="about-writing"
					kicker={m.about_writing_kicker()}
					title={m.about_writing_heading()}
					action={{ to: "/blog", label: m.about_writing_view_all() }}
				/>
				{posts.length > 0 ? (
					<div className="articles-marquee relative mt-5 overflow-hidden">
						<div
							className="articles-marquee-track flex w-max gap-4"
							style={{
								animationDuration: `${Math.max(32, posts.length * 6)}s`,
							}}
						>
							{marqueePosts.map(({ post, duplicate, key }) => {
								return (
									<div
										key={key}
										className="w-[19rem] shrink-0"
										aria-hidden={duplicate || undefined}
									>
										<Link
											to="/blog/$slug"
											params={{ slug: post.slug }}
											preload="intent"
											tabIndex={duplicate ? -1 : undefined}
											className="feature-card island-shell hud-corners group flex h-full flex-col rounded-2xl p-5 no-underline"
										>
											{post.coverImage && (
												<div className="mb-4 overflow-hidden rounded-xl border border-(--line) bg-(--chip-bg)">
													<img
														src={post.coverImage}
														alt=""
														width={1200}
														height={630}
														loading="eager"
														decoding="sync"
														className="aspect-[1200/630] w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
													/>
												</div>
											)}
											<div className="flex items-center justify-between gap-2">
												<time
													dateTime={post.date}
													className="font-mono text-xs text-(--sakura)"
												>
													{post.date}
												</time>
												<BookOpen
													size={15}
													className="text-(--ink-soft)"
													aria-hidden="true"
												/>
											</div>
											<h3 className="display-title mt-3 line-clamp-2 text-base font-bold text-(--ink) transition-colors group-hover:text-(--blush)">
												{localizedPostTitle(post, locale)}
											</h3>
											<p className="mt-2 line-clamp-3 text-sm leading-7 text-(--ink-soft)">
												{localizedPostDescription(post, locale)}
											</p>
											<span className="mt-auto inline-flex items-center gap-1.5 pt-4 font-mono text-xs text-(--sakura)">
												{m.blog_read_post()}
												<ArrowRight
													size={13}
													aria-hidden="true"
													className="transition-transform group-hover:translate-x-1"
												/>
											</span>
										</Link>
									</div>
								);
							})}
						</div>
					</div>
				) : (
					<p className="mt-5 text-sm text-(--ink-soft)">
						{m.about_writing_empty()}
					</p>
				)}
			</section>

			<Ornament />

			<div className="grid gap-5 md:grid-cols-2">
				<Card className="feature-card island-shell hud-corners rounded-2xl">
					<div className="p-6 md:p-7">
						<div className="flex items-center gap-2">
							<Mail size={15} className="text-(--sakura)" aria-hidden="true" />
							<h2 className="island-kicker">{m.about_contact_heading()}</h2>
						</div>
						<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
							{pickLocalized(about.contactNote, locale) ||
								m.about_contact_note()}
						</p>
						<ul className="mt-4 space-y-3">
							{profile.emails.map((email) => (
								<li key={email}>
									<a
										href={`mailto:${email}`}
										className="inline-flex items-center gap-2 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
									>
										{email}
										<ExternalLink size={12} aria-hidden="true" />
									</a>
								</li>
							))}
							<li className="font-mono text-xs text-(--ink-soft)">
								{m.social_qq_label({ value: profile.qq })}
							</li>
							<li className="font-mono text-xs text-(--ink-soft)">
								{m.social_wechat_label({ value: profile.wechat })}
							</li>
						</ul>
					</div>
				</Card>

				<Card className="feature-card island-shell hud-corners rounded-2xl">
					<div className="p-6 md:p-7">
						<div className="flex items-center gap-2">
							<ExternalLink
								size={15}
								className="text-(--sakura)"
								aria-hidden="true"
							/>
							<h2 className="island-kicker">{m.about_links_heading()}</h2>
						</div>
						<ul className="mt-4 space-y-3">
							<li>
								<a
									href={profile.github}
									target="_blank"
									rel="noopener noreferrer"
									className="inline-flex items-center gap-2 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
								>
									<Github size={13} aria-hidden="true" />
									{socialUrlLabel(profile.github)}
								</a>
							</li>
							<li>
								<a
									href={profile.juejin}
									target="_blank"
									rel="noopener noreferrer"
									className="inline-flex items-center gap-2 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
								>
									<ExternalLink size={12} aria-hidden="true" />
									{m.social_juejin_title()}
								</a>
							</li>
							<li>
								<a
									href={profile.twitter}
									target="_blank"
									rel="noopener noreferrer"
									className="inline-flex items-center gap-2 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
								>
									<Twitter size={13} aria-hidden="true" />
									{socialUrlLabel(profile.twitter)}
								</a>
							</li>
						</ul>
					</div>
				</Card>
			</div>

			<section aria-labelledby="about-faq" className="no-print mt-10">
				<h2 id="about-faq" className="island-kicker">
					{m.about_faq_heading()}
				</h2>
				<div className="mt-4 space-y-3">
					{faq.map((item) => (
						<details
							key={item.question}
							className="island-shell hud-corners rounded-xl p-4"
						>
							<summary className="cursor-pointer text-sm font-semibold text-(--ink)">
								{item.question}
							</summary>
							<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
								{item.answer}
							</p>
						</details>
					))}
				</div>
			</section>
		</div>
	);
}
