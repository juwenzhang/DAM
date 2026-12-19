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
import { Badge } from "#/components/ui/badge";
import { ActivityChart } from "#/features/projects/activity-chart";
import { formatDateTime } from "#/features/projects/components";
import {
	type CommitDetail,
	type CommitItem,
	getProjectActivity,
	getProjectCommit,
	getProjectCommits,
} from "#/features/projects/server";
import { jsonLdBreadcrumb, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/projects/github/$owner/$repo/")({
	loader: async ({ params }) => {
		const [commits, activity] = await Promise.all([
			getProjectCommits({
				data: { owner: params.owner, repo: params.repo, page: 1 },
			}),
			getProjectActivity({
				data: { owner: params.owner, repo: params.repo, page: 1 },
			}),
		]);
		return { commits, activity };
	},
	head: ({ params }) => {
		const title = params.repo;
		return pageHead({
			title: `${title} 概览 | GitHub 作品集 | DAM`,
			description: `${title}（${params.owner}/${params.repo}）项目概览：提交活跃度曲线与提交记录。`,
			path: `/projects/github/${params.owner}/${params.repo}`,
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "作品集", path: "/projects" },
					{ name: "GitHub", path: "/projects/github" },
					{
						name: title,
						path: `/projects/github/${params.owner}/${params.repo}`,
					},
				]),
			],
		});
	},
	pendingComponent: RepoOverviewSkeleton,
	component: RepoOverview,
});

function RepoOverview() {
	const { commits, activity } = Route.useLoaderData();
	const { owner, repo: repoName } = Route.useParams();

	return (
		<>
			<section aria-label="仓库活跃度" className="mt-6">
				<h2 className="display-title text-2xl font-bold text-(--ink)">
					活跃度
				</h2>
				<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
					{"ACTIVITY // FULL HISTORY"}
				</p>
				<div className="island-shell hud-corners mt-4 rounded-2xl p-4 md:p-5">
					<ActivityChart points={activity} />
				</div>
			</section>

			<Ornament />

			<section aria-label="提交记录">
				<h2 className="display-title text-2xl font-bold text-(--ink)">
					提交记录
				</h2>
				<p className="mt-1 font-mono text-[0.7rem] tracking-[0.14em] text-(--ink-soft) uppercase">
					{"COMMIT HISTORY // 点击展开变更详情"}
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
					{detail.files.length} 个文件变更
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
								二进制文件或 diff 为空，不展示补丁内容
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
					暂无提交记录
				</p>
				<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
					可能是私有仓库或 GitHub API 暂时不可用。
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
									aria-label={`在 GitHub 查看提交 ${commit.shortSha}`}
									title="在 GitHub 查看该 commit"
									className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-(--ink-soft) transition-colors hover:bg-(--chip-bg) hover:text-(--sakura)"
								>
									<ExternalLink size={14} aria-hidden="true" />
								</a>
							</div>

							{open && (
								<div className="border-t border-(--line) p-4">
									{loading ? (
										<p className="font-mono text-xs text-(--ink-soft)">
											读取变更详情…
										</p>
									) : detail ? (
										<CommitDetailView detail={detail} />
									) : (
										<p className="font-mono text-xs text-(--ink-soft)">
											无法获取该提交的变更详情（可能被 GitHub 限流或已删除）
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
						{loadingMore ? "加载中…" : "加载更多提交"}
					</button>
				</div>
			)}
		</div>
	);
}
