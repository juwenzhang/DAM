import { Link } from "@tanstack/react-router";
import { ArrowRight, ExternalLink, GitFork, Star } from "lucide-react";
import { MarkdownContent } from "#/components/markdown-content";
import { Badge } from "#/components/ui/badge";
import { Card } from "#/components/ui/card";
import { type Messages, useLocale, useM } from "#/lib/locale";
import type {
	ProjectReadme,
	ProjectRepo,
} from "#/modules/github/web/functions";
import type {
	ProjectStar,
	ProjectStatus,
} from "#/modules/projects/domain/project";

export function formatMonth(iso: string): string {
	if (!iso) return "—";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "—";
	return `${date.getFullYear()}.${String(date.getMonth() + 1).padStart(2, "0")}`;
}

export function formatDateTime(iso: string): string {
	if (!iso) return "—";
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return "—";
	const pad = (n: number) => String(n).padStart(2, "0");
	return `${date.getFullYear()}.${pad(date.getMonth() + 1)}.${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function hasStarContent(star: ProjectStar): boolean {
	return Boolean(star.situation || star.task || star.action || star.result);
}

function getStarRows(
	m: Messages,
): ReadonlyArray<readonly [keyof ProjectStar, string]> {
	return [
		["situation", m.projects_star_situation()],
		["task", m.projects_star_task()],
		["action", m.projects_star_action()],
		["result", m.projects_star_result()],
	];
}

function getStatusLabel(status: ProjectStatus, m: Messages): string {
	switch (status) {
		case "building":
			return m.projects_status_building();
		case "maintaining":
			return m.projects_status_maintaining();
		case "archived":
			return m.projects_status_archived();
	}
}

/** STAR 法则区块：任一字段非空时渲染 */
export function StarBlock({ star }: { star: ProjectStar }) {
	const m = useM();
	if (!hasStarContent(star)) return null;
	const starRows = getStarRows(m);

	return (
		<dl className="mt-4 space-y-2 rounded-xl border border-(--line) bg-(--chip-bg) p-3">
			{starRows.map(([key, label]) =>
				star[key] ? (
					<div key={key} className="grid grid-cols-[5.5rem_1fr] gap-2 text-xs">
						<dt className="font-mono text-[0.66rem] tracking-[0.1em] text-(--sakura-deep) uppercase">
							{label}
						</dt>
						<dd className="leading-6 text-(--ink-soft)">{star[key]}</dd>
					</div>
				) : null,
			)}
		</dl>
	);
}

/**
 * 标签解析：优先使用 GitHub 仓库 topics；
 * 没有 topics 时回退到 src/data/projects.ts 配置的默认 tag（techStack）；
 * 两者都没有时用主语言兜底。
 */
export function resolveTags(project: ProjectRepo, locale: string): string[] {
	if (project.topics.length > 0) return project.topics;
	const techStack =
		locale === "en" && project.techStackEn?.length
			? project.techStackEn
			: project.techStack;
	if (techStack.length > 0) return techStack;
	return project.language ? [project.language] : [];
}

export function localizedProjectDescription(
	project: ProjectRepo,
	locale: string,
): string {
	return locale === "en" && project.descriptionEn
		? project.descriptionEn
		: project.description;
}

/** 标签徽章通用样式（含 hover 高亮） */
export const TAG_BADGE_CLASS =
	"border-(--line) font-mono text-[0.7rem] text-(--ink-soft) transition-all duration-150 hover:border-(--sakura) hover:bg-(--chip-bg) hover:text-(--sakura) hover:shadow-[0_0_12px_rgba(232,180,196,0.25)]";

export function ProjectCard({ project }: { project: ProjectRepo }) {
	const m = useM();
	const locale = useLocale();
	const stack = resolveTags(project, locale);
	const description = localizedProjectDescription(project, locale);

	return (
		<Card className="feature-card island-shell hud-corners group rounded-2xl">
			<div className="flex h-full flex-col p-6 md:p-7">
				{project.coverImage && (
					<Link
						to="/about/projects/github/$owner/$repo"
						params={{ owner: project.owner, repo: project.repo }}
						preload="intent"
						aria-label={`${project.title} cover`}
						className="group/cover mb-5 block aspect-[1200/630] overflow-hidden rounded-xl border border-(--line) bg-(--void-deep) no-underline"
					>
						<img
							src={project.coverImage}
							alt={`${project.title} cover`}
							width={1200}
							height={630}
							loading="lazy"
							decoding="async"
							className="h-full w-full object-cover transition-transform duration-500 group-hover/cover:scale-[1.04]"
						/>
					</Link>
				)}
				<div className="flex items-center justify-between gap-3">
					<span className="font-mono text-xs text-(--ink-soft)">
						{formatMonth(project.createdAt)} — {formatMonth(project.pushedAt)}
					</span>
					{project.status && (
						<Badge
							variant="outline"
							className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.7rem] tracking-[0.12em] text-(--sakura) uppercase"
						>
							{getStatusLabel(project.status, m)}
						</Badge>
					)}
				</div>

				<Link
					to="/about/projects/github/$owner/$repo"
					params={{ owner: project.owner, repo: project.repo }}
					preload="intent"
					className="mt-4 no-underline"
				>
					<h2 className="display-title text-xl font-bold text-(--ink) transition-colors group-hover:text-(--blush)">
						{project.title}
					</h2>
				</Link>
				<p className="mt-1 font-mono text-[0.7rem] text-(--ink-soft)">
					{project.fullName}
				</p>

				<p className="mt-3 flex-1 text-sm leading-7 text-(--ink-soft)">
					{description || m.common_no_description()}
				</p>

				<StarBlock star={project.star} />

				<div className="mt-5 flex flex-wrap items-center gap-2 border-t border-(--line) pt-4">
					{stack.map((tech) => (
						<Badge key={tech} variant="outline" className={TAG_BADGE_CLASS}>
							{tech}
						</Badge>
					))}
				</div>

				<div className="mt-4 flex items-center gap-4 text-xs text-(--ink-soft)">
					<span className="inline-flex items-center gap-1">
						<Star size={13} aria-hidden="true" />
						{project.stars}
					</span>
					<span className="inline-flex items-center gap-1">
						<GitFork size={13} aria-hidden="true" />
						{project.forks}
					</span>
					<Link
						to="/about/projects/github/$owner/$repo"
						params={{ owner: project.owner, repo: project.repo }}
						preload="intent"
						className="ml-auto inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline transition-colors hover:text-(--blush)"
					>
						<ArrowRight size={13} aria-hidden="true" />
						{m.projects_view_details()}
					</Link>
					<a
						href={project.url}
						target="_blank"
						rel="noopener noreferrer"
						className="inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline transition-colors hover:text-(--blush)"
					>
						GitHub
						<ExternalLink size={12} aria-hidden="true" />
					</a>
				</div>
			</div>
		</Card>
	);
}

/** README 渲染区：HTML 已过 rehype-sanitize 处理 */
export function ReadmeArticle({
	readme,
	fallbackNote,
}: {
	readme: ProjectReadme;
	fallbackNote?: string;
}) {
	return (
		<section className="rise-in mt-6" aria-label="README">
			<div className="island-shell hud-corners rounded-2xl p-6 md:p-10">
				<div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--line) pb-4">
					<div>
						<p className="island-kicker">README</p>
						<h2 className="display-title mt-1 text-xl font-bold text-(--ink)">
							{readme.filename}
						</h2>
					</div>
				</div>
				{fallbackNote && (
					<p className="mt-3 font-mono text-[0.68rem] text-(--ink-soft)">
						{fallbackNote}
					</p>
				)}
				<MarkdownContent html={readme.html} className="mt-6" />
			</div>
		</section>
	);
}
