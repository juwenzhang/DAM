import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { FileIcon } from "#/components/file-icon";
import { CodeSkeleton } from "#/components/layout/RouteStates";
import { formatDateTime } from "#/features/projects/components";
import {
	getProjectCode,
	type RepoFileView,
	type RepoTreeItem,
} from "#/features/projects/server";
import { jsonLdBreadcrumb, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/projects/github/$owner/$repo/code")({
	validateSearch: (search: Record<string, unknown>): { path?: string } => {
		const path =
			typeof search.path === "string" && search.path.length > 0
				? search.path
				: undefined;
		return { path };
	},
	loaderDeps: ({ search }) => ({ path: search.path ?? "" }),
	loader: async ({ params, deps }) =>
		getProjectCode({
			data: { owner: params.owner, repo: params.repo, path: deps.path },
		}),
	head: ({ params }) =>
		pageHead({
			title: `${params.repo} 代码浏览 | GitHub 作品集 | DAM`,
			description: `在线浏览 ${params.owner}/${params.repo} 的目录结构、文件内容与最近提交记录。`,
			path: `/projects/github/${params.owner}/${params.repo}/code`,
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "作品集", path: "/projects" },
					{ name: "GitHub", path: "/projects/github" },
					{
						name: params.repo,
						path: `/projects/github/${params.owner}/${params.repo}`,
					},
					{
						name: "代码浏览",
						path: `/projects/github/${params.owner}/${params.repo}/code`,
					},
				]),
			],
		}),
	pendingComponent: CodeSkeleton,
	component: CodePage,
});

function formatBytes(bytes: number): string {
	if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
	if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
	return `${bytes} B`;
}

function DirList({
	items,
	onOpen,
}: {
	items: RepoTreeItem[];
	onOpen: (path: string) => void;
}) {
	if (items.length === 0) {
		return (
			<p className="p-6 text-center font-mono text-xs text-(--ink-soft)">
				空目录
			</p>
		);
	}

	return (
		<div>
			<div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] gap-4 border-b border-(--line) bg-(--chip-bg) px-4 py-2 font-mono text-[0.64rem] tracking-[0.12em] text-(--ink-soft) uppercase sm:grid">
				<span>名称</span>
				<span>最近提交</span>
				<span>时间</span>
			</div>
			<ul>
				{items.map((item) => (
					<li
						key={item.path}
						className="border-b border-(--line) last:border-b-0"
					>
						<button
							type="button"
							onClick={() => onOpen(item.path)}
							className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-left transition-colors hover:bg-(--chip-bg) sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:gap-4"
						>
							<span className="flex min-w-0 items-center gap-2">
								<FileIcon name={item.name} isDir={item.type === "dir"} />
								<span className="truncate font-mono text-sm text-(--ink)">
									{item.name}
								</span>
							</span>
							<span className="hidden min-w-0 truncate font-mono text-xs text-(--ink-soft) sm:block">
								{item.commitMessage || "—"}
							</span>
							<span className="shrink-0 font-mono text-[0.66rem] text-(--ink-soft)">
								{item.commitDate ? formatDateTime(item.commitDate) : "—"}
							</span>
						</button>
					</li>
				))}
			</ul>
		</div>
	);
}

function FileView({
	view,
	owner,
	repo,
}: {
	view: RepoFileView;
	owner: string;
	repo: string;
}) {
	const githubUrl = `https://github.com/${owner}/${repo}/blob/HEAD/${view.path}`;

	return (
		<div>
			<div className="flex flex-wrap items-center justify-between gap-3 border-b border-(--line) px-4 py-2.5 font-mono text-xs text-(--ink-soft)">
				<span className="inline-flex min-w-0 items-center gap-2">
					<FileIcon name={view.name} isDir={false} />
					<span className="truncate text-(--ink)">{view.name}</span>
					<span className="text-(--ink-soft)">{formatBytes(view.size)}</span>
				</span>
				<a
					href={githubUrl}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
				>
					在 GitHub 查看
					<ExternalLink size={12} aria-hidden="true" />
				</a>
			</div>

			{view.binary ? (
				<p className="p-6 text-center font-mono text-xs text-(--ink-soft)">
					二进制文件，不支持预览
				</p>
			) : view.truncated ? (
				<p className="p-6 text-center font-mono text-xs text-(--ink-soft)">
					文件过大（超过 300KB），不支持预览
				</p>
			) : view.html ? (
				<div
					className="md-content overflow-x-auto [&_pre]:m-0 [&_pre]:rounded-none [&_pre]:border-0 [&_pre]:bg-transparent"
					// biome-ignore lint/security/noDangerouslySetInnerHtml: 由 shiki codeToHtml 生成并转义
					dangerouslySetInnerHTML={{ __html: view.html }}
				/>
			) : (
				<p className="p-6 text-center font-mono text-xs text-(--ink-soft)">
					无法预览该文件
				</p>
			)}
		</div>
	);
}

function CodePage() {
	const view = Route.useLoaderData();
	const { owner, repo: repoName } = Route.useParams();
	const navigate = useNavigate();

	const goTo = (path: string) => {
		navigate({
			to: "/projects/github/$owner/$repo/code",
			params: { owner, repo: repoName },
			search: path ? { path } : {},
		});
	};

	const segments = (view?.path ?? "").split("/").filter(Boolean);

	return (
		<section aria-label="代码浏览" className="mt-6">
			<div className="island-shell hud-corners overflow-hidden rounded-2xl">
				<div className="flex items-center gap-1 overflow-x-auto border-b border-(--line) px-4 py-3 font-mono text-xs whitespace-nowrap">
					<button
						type="button"
						onClick={() => goTo("")}
						className="text-(--sakura) transition-colors hover:text-(--blush)"
					>
						{owner}/{repoName}
					</button>
					{segments.map((segment, index) => {
						const accPath = segments.slice(0, index + 1).join("/");
						const isLast = index === segments.length - 1;
						return (
							<span key={accPath} className="flex items-center gap-1">
								<span className="text-(--ink-soft)">/</span>
								{isLast ? (
									<span className="text-(--ink)">{segment}</span>
								) : (
									<button
										type="button"
										onClick={() => goTo(accPath)}
										className="text-(--sakura) transition-colors hover:text-(--blush)"
									>
										{segment}
									</button>
								)}
							</span>
						);
					})}
				</div>

				{!view ? (
					<p className="p-10 text-center font-mono text-xs text-(--ink-soft)">
						无法读取该目录或文件（可能不存在，或 GitHub API 暂时不可用）
					</p>
				) : view.kind === "dir" ? (
					<DirList items={view.items} onOpen={goTo} />
				) : (
					<FileView view={view} owner={owner} repo={repoName} />
				)}
			</div>
		</section>
	);
}
