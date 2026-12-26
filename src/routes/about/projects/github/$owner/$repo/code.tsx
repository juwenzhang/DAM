import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ExternalLink } from "lucide-react";
import { FileIcon } from "#/components/file-icon";
import { CodeSkeleton } from "#/components/layout/RouteStates";
import { useM } from "#/lib/locale";
import { jsonLdBreadcrumb, pageHead } from "#/lib/seo";
import {
	getProjectCode,
	type RepoFileView,
	type RepoTreeItem,
} from "#/modules/github/web/functions";
import { formatDateTime } from "#/modules/projects/web/components/project-components";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute(
	"/about/projects/github/$owner/$repo/code",
)({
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
			title: m.code_meta_title({ repo: params.repo }),
			description: m.code_meta_description({
				owner: params.owner,
				repo: params.repo,
			}),
			path: `/about/projects/github/${params.owner}/${params.repo}/code`,
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_projects(), path: "/about/projects" },
					{ name: "GitHub", path: "/about/projects/github" },
					{
						name: params.repo,
						path: `/about/projects/github/${params.owner}/${params.repo}`,
					},
					{
						name: m.code_breadcrumb(),
						path: `/about/projects/github/${params.owner}/${params.repo}/code`,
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
	const m = useM();

	if (items.length === 0) {
		return (
			<p className="p-6 text-center font-mono text-xs text-(--ink-soft)">
				{m.code_empty_dir()}
			</p>
		);
	}

	return (
		<div>
			<div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_auto] gap-4 border-b border-(--line) bg-(--chip-bg) px-4 py-2 font-mono text-[0.64rem] tracking-[0.12em] text-(--ink-soft) uppercase sm:grid">
				<span>{m.code_col_name()}</span>
				<span>{m.code_col_last_commit()}</span>
				<span>{m.code_col_time()}</span>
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
	const m = useM();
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
					{m.code_view_github()}
					<ExternalLink size={12} aria-hidden="true" />
				</a>
			</div>

			{view.binary ? (
				<p className="p-6 text-center font-mono text-xs text-(--ink-soft)">
					{m.code_binary_unsupported()}
				</p>
			) : view.truncated ? (
				<p className="p-6 text-center font-mono text-xs text-(--ink-soft)">
					{m.code_too_large()}
				</p>
			) : view.html ? (
				<div
					className="md-content overflow-x-auto [&_pre]:m-0 [&_pre]:rounded-none [&_pre]:border-0 [&_pre]:bg-transparent"
					// biome-ignore lint/security/noDangerouslySetInnerHtml: 由 shiki codeToHtml 生成并转义
					dangerouslySetInnerHTML={{ __html: view.html }}
				/>
			) : (
				<p className="p-6 text-center font-mono text-xs text-(--ink-soft)">
					{m.code_cannot_preview()}
				</p>
			)}
		</div>
	);
}

function CodePage() {
	const m = useM();
	const view = Route.useLoaderData();
	const { owner, repo: repoName } = Route.useParams();
	const navigate = useNavigate();

	const goTo = (path: string) => {
		navigate({
			to: "/about/projects/github/$owner/$repo/code",
			params: { owner, repo: repoName },
			search: path ? { path } : {},
		});
	};

	const segments = (view?.path ?? "").split("/").filter(Boolean);

	return (
		<section aria-label={m.code_breadcrumb()} className="mt-6">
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
						{m.code_load_error()}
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
