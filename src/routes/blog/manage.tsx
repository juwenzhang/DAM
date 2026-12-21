import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Eye, Loader2, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useState } from "react";
import { OwnerOnlyNotice } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import {
	deletePostFn,
	listAdminPostsFn,
} from "#/features/blog/admin.functions";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { cn } from "#/lib/utils";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/blog/manage")({
	head: () =>
		pageHead({
			title: `${m.blog_manage_title()} | DAM`,
			description: m.blog_manage_kicker(),
			path: "/blog/manage",
			noIndex: true,
		}),
	loader: async () => listAdminPostsFn(),
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: ManagePostsPage,
});

type AdminPost = {
	slug: string;
	title: string;
	status: "draft" | "published" | "pending_review" | "archived";
	visibility: "public" | "private";
	date: string;
	updatedAt: string;
	coverImage: string;
	viewCount: number;
	tags: string[];
	reviewNote?: string | null;
};

type StatusFilter = "all" | "published" | "draft" | "pending_review";

function adminStatusLabel(
	status: AdminPost["status"],
	m: ReturnType<typeof useM>,
): string {
	if (status === "published") return m.editor_status_published();
	if (status === "pending_review") return m.editor_status_pending_review();
	return m.editor_status_draft();
}

function ManagePostsPage() {
	const m = useM();
	const router = useRouter();
	const loaderData = Route.useLoaderData();
	const [query, setQuery] = useState("");
	const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
	const [deleteTarget, setDeleteTarget] = useState<AdminPost | null>(null);
	const [deleting, setDeleting] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);

	if (!loaderData.allowed) {
		return (
			<div className="page-wrap pt-14 pb-24">
				<OwnerOnlyNotice />
			</div>
		);
	}

	const posts = loaderData.posts as AdminPost[];
	const keyword = query.trim().toLowerCase();
	const filtered = posts.filter((post) => {
		if (statusFilter !== "all" && post.status !== statusFilter) return false;
		if (!keyword) return true;
		return (
			post.title.toLowerCase().includes(keyword) ||
			post.slug.toLowerCase().includes(keyword) ||
			post.tags.some((tag) => tag.toLowerCase().includes(keyword))
		);
	});

	async function handleDelete() {
		if (!deleteTarget) return;
		setDeleting(true);
		setError(null);
		setNotice(null);
		try {
			const result = await deletePostFn({ data: { slug: deleteTarget.slug } });
			setDeleteTarget(null);
			const base = m.blog_manage_deleted({ slug: result.slug });
			setNotice(
				result.warnings.length > 0
					? `${base} · ${m.blog_manage_warning({
							detail: result.warnings.join("; "),
						})}`
					: base,
			);
			await router.invalidate();
		} catch (deleteError) {
			setError(
				deleteError instanceof Error
					? deleteError.message
					: m.blog_manage_delete_error(),
			);
		} finally {
			setDeleting(false);
		}
	}

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.blog_manage_kicker()}
				title={m.blog_manage_title()}
				sub={m.blog_manage_sub()}
			/>

			<div className="mt-10 space-y-5">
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
						<div className="flex flex-wrap items-center gap-2">
							<label className="relative">
								<span className="sr-only">
									{m.blog_manage_search_placeholder()}
								</span>
								<Search
									size={15}
									aria-hidden="true"
									className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-(--ink-soft)"
								/>
								<input
									value={query}
									onChange={(event) => setQuery(event.target.value)}
									placeholder={m.blog_manage_search_placeholder()}
									className="w-64 max-w-full rounded-xl border border-(--line) bg-(--chip-bg) py-2 pr-3 pl-9 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)"
								/>
							</label>
							<div className="flex items-center gap-1 rounded-lg border border-(--line) bg-(--chip-bg) p-1">
								{(
									[
										["all", m.blog_manage_filter_all()],
										["published", m.blog_manage_filter_published()],
										["pending_review", m.editor_status_pending_review()],
										["draft", m.blog_manage_filter_draft()],
									] as const
								).map(([value, label]) => (
									<button
										key={value}
										type="button"
										onClick={() => setStatusFilter(value)}
										className={cn(
											"rounded-md px-3 py-1.5 text-xs transition-colors",
											statusFilter === value
												? "bg-(--sakura)/15 text-(--sakura)"
												: "text-(--ink-soft) hover:text-(--ink)",
										)}
									>
										{label}
									</button>
								))}
							</div>
						</div>
						<div className="flex items-center gap-3">
							<span className="font-mono text-xs text-(--ink-soft)">
								{m.blog_manage_count({ count: `${filtered.length}` })}
							</span>
							<Button asChild size="sm">
								<Link to="/blog/new" preload="intent">
									<Plus aria-hidden="true" />
									{m.blog_manage_new()}
								</Link>
							</Button>
						</div>
					</div>
				</Card>

				{filtered.length === 0 ? (
					<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
						{m.blog_manage_empty()}
					</Card>
				) : (
					<div className="space-y-3">
						{filtered.map((post) => (
							<Card
								key={post.slug}
								className="island-shell hud-corners rounded-2xl p-4 md:p-5"
							>
								<div className="flex flex-col gap-4 md:flex-row md:items-center">
									{post.coverImage ? (
										<img
											src={post.coverImage}
											alt=""
											loading="lazy"
											className="aspect-[1200/630] w-full rounded-xl border border-(--line) object-cover md:w-44 md:shrink-0"
										/>
									) : (
										<div className="flex aspect-[1200/630] w-full items-center justify-center rounded-xl border border-dashed border-(--line) bg-(--chip-bg) font-mono text-[0.68rem] text-(--ink-soft) md:w-44 md:shrink-0">
											{adminStatusLabel(post.status, m)}
										</div>
									)}
									<div className="min-w-0 flex-1">
										<div className="flex flex-wrap items-center gap-2">
											<Badge
												variant="outline"
												className={cn(
													"font-mono text-[0.65rem]",
													post.status === "published"
														? "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
														: post.status === "pending_review"
															? "border-sky-400/40 bg-sky-500/10 text-sky-200"
															: "border-amber-400/40 bg-amber-500/10 text-amber-200",
												)}
											>
												{adminStatusLabel(post.status, m)}
											</Badge>
											<Badge
												variant="outline"
												className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)"
											>
												{post.visibility === "private"
													? m.my_posts_visibility_private()
													: m.my_posts_visibility_public()}
											</Badge>
											<span className="font-mono text-[0.68rem] text-(--ink-soft)">
												{post.date}
											</span>
											<span className="font-mono text-[0.68rem] text-(--ink-soft)">
												{m.blog_manage_updated({
													date: post.updatedAt.slice(0, 10),
												})}
											</span>
											<span className="inline-flex items-center gap-1 font-mono text-[0.68rem] text-(--ink-soft)">
												<Eye size={11} aria-hidden="true" />
												{m.blog_views({ count: `${post.viewCount ?? 0}` })}
											</span>
										</div>
										<h2 className="display-title mt-2 truncate text-lg font-bold text-(--ink)">
											{post.title || post.slug}
										</h2>
										<p className="mt-1 font-mono text-xs text-(--ink-soft)">
											/{post.slug}
										</p>
										{post.tags.length > 0 && (
											<div className="mt-2 flex flex-wrap gap-1.5">
												{post.tags.map((tag) => (
													<Badge
														key={tag}
														variant="outline"
														className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.65rem] text-(--ink-soft)"
													>
														{tag}
													</Badge>
												))}
											</div>
										)}
									</div>
									<div className="flex flex-wrap items-center gap-2 md:justify-end">
										{post.status === "published" && (
											<Button asChild size="sm" variant="outline">
												<Link
													to="/blog/$slug"
													params={{ slug: post.slug }}
													preload="intent"
												>
													<Eye aria-hidden="true" />
													{m.blog_manage_view()}
												</Link>
											</Button>
										)}
										<Button asChild size="sm" variant="outline">
											<Link
												to="/blog/edit/$slug"
												params={{ slug: post.slug }}
												preload="intent"
											>
												<Pencil aria-hidden="true" />
												{m.blog_manage_edit()}
											</Link>
										</Button>
										<Button
											type="button"
											size="sm"
											variant="outline"
											className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
											onClick={() => {
												setError(null);
												setNotice(null);
												setDeleteTarget(post);
											}}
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
			</div>

			<Dialog
				open={Boolean(deleteTarget)}
				onOpenChange={(open) => {
					if (!open && !deleting) setDeleteTarget(null);
				}}
			>
				<DialogContent>
					<DialogTitle>{m.blog_manage_delete_title()}</DialogTitle>
					<DialogDescription className="mt-2 leading-7">
						{m.blog_manage_delete_desc({
							title: deleteTarget?.title || deleteTarget?.slug || "",
						})}
					</DialogDescription>
					<div className="mt-6 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={deleting}
							onClick={() => setDeleteTarget(null)}
						>
							{m.blog_manage_delete_cancel()}
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={deleting}
							onClick={() => void handleDelete()}
						>
							{deleting && (
								<Loader2 className="animate-spin" aria-hidden="true" />
							)}
							{deleting
								? m.blog_manage_deleting()
								: m.blog_manage_delete_confirm()}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}
