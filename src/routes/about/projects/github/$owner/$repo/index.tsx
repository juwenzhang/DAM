import { createFileRoute } from "@tanstack/react-router";
import {
	ChevronDown,
	ChevronRight,
	ExternalLink,
	Minus,
	Plus,
} from "lucide-react";
import { useState } from "react";
import { Ornament } from "#/components/decor";
import { RepoOverviewSkeleton } from "#/components/layout/RouteStates";
import { MarkdownContent } from "#/components/markdown-content";
import { Badge } from "#/components/ui/badge";
import { useM } from "#/lib/locale";
import { jsonLdBreadcrumb, pageHead } from "#/lib/seo";
import {
	type CommitDetail,
	type CommitItem,
	getProjectActivity,
	getProjectCommit,
	getProjectCommits,
} from "#/modules/github/web/functions";
import { ActivityChart } from "#/modules/projects/web/components/activity-chart";
import { formatDateTime } from "#/modules/projects/web/components/project-components";
import { getProjectDetailFn } from "#/modules/projects/web/functions";
import { m } from "#/paraglide/messages";
import { getLocale } from "#/paraglide/runtime";

export const Route = createFileRoute("/about/projects/github/$owner/$repo/")({
	loader: async ({ params }) => {
		const lang = getLocale() === "en" ? "en" : "zh";
		const [commits, activity, detail] = await Promise.all([
			getProjectCommits({
				data: { owner: params.owner, repo: params.repo, page: 1 },
			}),
			getProjectActivity({
				data: { owner: params.owner, repo: params.repo, page: 1 },
			}),
			getProjectDetailFn({
				data: { owner: params.owner, repo: params.repo, lang },
			}),
		]);
		return { commits, activity, detailHtml: detail.html };
	},
	head: ({ params }) => {
		const title = params.repo;
		const fullName = `${params.owner}/${params.repo}`;
		return pageHead({
			title: m.repo_overview_meta_title({ repo: title }),
			description: m.repo_overview_meta_description({ repo: title, fullName }),
			path: `/about/projects/github/${params.owner}/${params.repo}`,
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/about/projects" },
					{ name: "GitHub", path: "/about/projects/github" },
					{
						name: title,
						path: `/about/projects/github/${params.owner}/${params.repo}`,
					},
				]),
			],
		});
	},
	pendingComponent: RepoOverviewSkeleton,
	component: RepoOverview,
});

function RepoOverview() {
	const m = useM();
	const { commits, activity, detailHtml } = Route.useLoaderData();
	const { owner, repo: repoName } = Route.useParams();

	return (
		<>
			{detailHtml && (
				<>
					<section aria-label={m.repo_detail_title()} className="mt-6">
						<h2 className="display-title text-2xl font-bold text-(--ink)">
							{m.repo_detail_title()}
						</h2>
						<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
							{m.repo_detail_sub()}
						</p>
						<div className="island-shell hud-corners mt-4 rounded-2xl p-6 md:p-8">
							<MarkdownContent html={detailHtml} />
						</div>
					</section>

					<Ornament />
				</>
			)}

			<section aria-label={m.repo_activity_aria()} className="mt-6">
				<h2 className="display-title text-2xl font-bold text-(--ink)">
					{m.repo_activity_title()}
				</h2>
				<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
					{m.repo_activity_sub()}
				</p>
				<div className="island-shell hud-corners mt-4 rounded-2xl p-4 md:p-5">
					<ActivityChart points={activity} />
				</div>
			</section>

			<Ornament />

			<section aria-label={m.repo_commits_aria()}>
				<h2 className="display-title text-2xl font-bold text-(--ink)">
					{m.repo_commits_title()}
				</h2>
				<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
					{m.repo_commits_sub()}
				</p>
				<RepoCommits
					key={`${owner}/${repoName}`}
					owner={owner}
					repo={repoName}
					initialCommits={commits}
				/>
			</section>
		</>
	);
}

function CommitDetailView({ detail }: { detail: CommitDetail }) {
	const m = useM();
	return (
		<div className="space-y-4">
			{detail.body.includes("\n") && (
				<pre className="font-mono text-xs leading-6 whitespace-pre-wrap text-(--ink-soft)">
					{detail.body}
				</pre>
			)}

			<div className="flex flex-wrap items-center gap-3 font-mono text-[0.68rem]">
				<span className="inline-flex items-center gap-1 text-emerald-400">
					<Plus size={12} aria-hidden="true" />
					{detail.stats.additions}
				</span>
				<span className="inline-flex items-center gap-1 text-rose-400">
					<Minus size={12} aria-hidden="true" />
					{detail.stats.deletions}
				</span>
				<span className="text-(--ink-soft)">
					{m.repo_commit_files_changed({ count: `${detail.files.length}` })}
				</span>
			</div>

			<div className="space-y-3">
				{detail.files.map((file) => (
					<div
						key={file.filename}
						className="overflow-hidden rounded-xl border border-(--line) bg-(--chip-bg)"
					>
						<div className="flex flex-wrap items-center gap-2 border-b border-(--line) px-3 py-2 font-mono text-[0.68rem]">
							<Badge
								variant="outline"
								className="border-(--chip-line) font-mono text-[0.62rem] text-(--sakura) uppercase"
							>
								{file.status}
							</Badge>
							<span className="min-w-0 flex-1 break-all text-(--ink)">
								{file.filename}
							</span>
							<span className="text-emerald-400">+{file.additions}</span>
							<span className="text-rose-400">-{file.deletions}</span>
						</div>

						{file.patch ? (
							<pre className="max-h-80 overflow-auto p-3 font-mono text-[0.66rem] leading-5">
								{file.patch.split("\n").map((line, idx) => {
									const cls = line.startsWith("+")
										? "text-emerald-400"
										: line.startsWith("-")
											? "text-rose-400"
											: line.startsWith("@@")
												? "text-(--sakura)"
												: "text-(--ink-soft)";
									return (
										// biome-ignore lint/suspicious/noArrayIndexKey: diff 行无唯一 id，按行序渲染
										<div key={`${idx}-${line.slice(0, 24)}`} className={cls}>
											{line || " "}
										</div>
									);
								})}
							</pre>
						) : (
							<p className="p-3 font-mono text-[0.68rem] text-(--ink-soft)">
								{m.repo_commit_no_patch()}
							</p>
						)}
					</div>
				))}
			</div>
		</div>
	);
}

function RepoCommits({
	owner,
	repo,
	initialCommits,
}: {
	owner: string;
	repo: string;
	initialCommits: CommitItem[];
}) {
	const m = useM();
	const [commits, setCommits] = useState<CommitItem[]>(initialCommits);
	const [page, setPage] = useState(1);
	const [loadingMore, setLoadingMore] = useState(false);
	const [expandedSha, setExpandedSha] = useState<string | null>(null);
	const [details, setDetails] = useState<Record<string, CommitDetail | null>>(
		{},
	);
	const [loadingSha, setLoadingSha] = useState<string | null>(null);

	const loadMore = async () => {
		setLoadingMore(true);
		try {
			const next = await getProjectCommits({
				data: { owner, repo, page: page + 1 },
			});
			setCommits((prev) => [...prev, ...next]);
			setPage((prev) => prev + 1);
		} finally {
			setLoadingMore(false);
		}
	};

	const toggle = async (sha: string) => {
		if (expandedSha === sha) {
			setExpandedSha(null);
			return;
		}
		setExpandedSha(sha);
		if (details[sha] !== undefined) return;

		setLoadingSha(sha);
		try {
			const detail = await getProjectCommit({
				data: { owner, repo, sha },
			});
			setDetails((prev) => ({ ...prev, [sha]: detail }));
		} finally {
			setLoadingSha(null);
		}
	};

	if (commits.length === 0) {
		return (
			<div className="island-shell hud-corners mt-6 rounded-2xl p-10 text-center">
				<p className="display-title text-lg font-bold text-(--ink)">
					{m.repo_commits_empty_title()}
				</p>
				<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
					{m.repo_commits_empty_body()}
				</p>
			</div>
		);
	}

	return (
		<div className="mt-6">
			<ul className="space-y-3">
				{commits.map((commit) => {
					const open = expandedSha === commit.sha;
					const detail = details[commit.sha];
					const loading = loadingSha === commit.sha && !detail;

					return (
						<li
							key={commit.sha}
							className="island-shell hud-corners overflow-hidden rounded-xl"
						>
							<div className="flex items-center gap-2 p-4">
								<button
									type="button"
									onClick={() => toggle(commit.sha)}
									aria-expanded={open}
									className="flex min-w-0 flex-1 items-center gap-3 text-left"
								>
									{open ? (
										<ChevronDown
											size={15}
											aria-hidden="true"
											className="shrink-0 text-(--sakura)"
										/>
									) : (
										<ChevronRight
											size={15}
											aria-hidden="true"
											className="shrink-0 text-(--ink-soft)"
										/>
									)}
									<span className="min-w-0 flex-1">
										<span className="block truncate text-sm text-(--ink)">
											{commit.message}
										</span>
										<span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[0.66rem] text-(--ink-soft)">
											<span className="text-(--sakura-deep)">
												{commit.shortSha}
											</span>
											<span>{commit.authorName}</span>
											<span>{formatDateTime(commit.date)}</span>
										</span>
									</span>
								</button>
								<a
									href={commit.url}
									target="_blank"
									rel="noopener noreferrer"
									aria-label={m.repo_commit_view_github_aria({
										sha: commit.shortSha,
									})}
									title={m.repo_commit_view_github_title()}
									className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-(--ink-soft) transition-colors hover:bg-(--chip-bg) hover:text-(--sakura)"
								>
									<ExternalLink size={14} aria-hidden="true" />
								</a>
							</div>

							{open && (
								<div className="border-t border-(--line) p-4">
									{loading ? (
										<p className="font-mono text-xs text-(--ink-soft)">
											{m.repo_commit_loading()}
										</p>
									) : detail ? (
										<CommitDetailView detail={detail} />
									) : (
										<p className="font-mono text-xs text-(--ink-soft)">
											{m.repo_commit_error()}
										</p>
									)}
								</div>
							)}
						</li>
					);
				})}
			</ul>

			{commits.length >= 20 && (
				<div className="mt-6 flex justify-center">
					<button
						type="button"
						onClick={loadMore}
						disabled={loadingMore}
						className="inline-flex items-center gap-2 rounded-full border border-(--chip-line) bg-(--chip-bg) px-5 py-2 font-mono text-xs text-(--sakura) transition-colors hover:border-(--sakura) disabled:opacity-50"
					>
						{loadingMore
							? m.repo_commits_loading_more()
							: m.repo_commits_load_more()}
					</button>
				</div>
			)}
		</div>
	);
}
