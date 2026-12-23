import { Link, useRouter } from "@tanstack/react-router";
import { Eye, Loader2, Pencil, Plus, Send, Trash2 } from "lucide-react";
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
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import { useViewer } from "#/modules/auth/web/use-viewer";
import type { PostCollaboratorView } from "#/modules/blog/domain/post";
import {
	deleteMyPostFn,
	setMyPostVisibilityFn,
	submitMyPostForReviewFn,
} from "#/modules/blog/web/functions/account.functions";

export interface MyPostItem {
	slug: string;
	title: string;
	status: "draft" | "pending_review" | "published";
	visibility: "public" | "private";
	date: string;
	updatedAt: string;
	coverImage: string;
	viewCount: number;
	tags: string[];
	reviewNote: string | null;
	submittedAt: string | null;
	collaborators: PostCollaboratorView[];
}

function statusLabel(
	status: MyPostItem["status"],
	m: ReturnType<typeof useM>,
): string {
	if (status === "published") return m.editor_status_published();
	if (status === "pending_review") return m.editor_status_pending_review();
	return m.editor_status_draft();
}

export function MyPostsPanel({
	posts,
	canWrite,
}: {
	posts: MyPostItem[];
	canWrite: boolean;
}) {
	const m = useM();
	const router = useRouter();
	const { data: viewer } = useViewer();
	const [working, setWorking] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<MyPostItem | null>(null);

	const runAction = async (
		key: string,
		fn: () => Promise<unknown>,
		successMessage?: string,
	) => {
		setWorking(key);
		setError(null);
		setNotice(null);
		try {
			await fn();
			if (successMessage) setNotice(successMessage);
			await router.invalidate();
		} catch (cause) {
			setError(
				cause instanceof Error ? cause.message : m.my_posts_action_failed(),
			);
		} finally {
			setWorking(null);
		}
	};

	const submitForReview = (post: MyPostItem) =>
		runAction(
			`submit:${post.slug}`,
			() => submitMyPostForReviewFn({ data: { slug: post.slug } }),
			m.my_posts_submitted(),
		);

	const toggleVisibility = (post: MyPostItem) =>
		runAction(
			`visibility:${post.slug}`,
			() =>
				setMyPostVisibilityFn({
					data: {
						slug: post.slug,
						visibility: post.visibility === "public" ? "private" : "public",
					},
				}),
			post.visibility === "public"
				? m.my_posts_set_private_done()
				: m.my_posts_set_public_done(),
		);

	const confirmDelete = async () => {
		if (!deleteTarget) return;
		await runAction(
			`delete:${deleteTarget.slug}`,
			() => deleteMyPostFn({ data: { slug: deleteTarget.slug } }),
			m.my_posts_deleted(),
		);
		setDeleteTarget(null);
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
			{canWrite && (
				<div className="flex justify-end">
					<Button asChild size="sm">
						<Link to="/blog/new" preload="intent">
							<Plus aria-hidden="true" />
							{m.my_posts_new()}
						</Link>
					</Button>
				</div>
			)}
			{posts.length === 0 ? (
				<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
					{m.my_posts_empty()}
				</Card>
			) : (
				<div className="space-y-3">
					{posts.map((post) => {
						const canPublic =
							post.visibility === "private" && Boolean(viewer?.isOwner);
						const canDelete =
							Boolean(viewer?.isOwner) ||
							!(post.status === "published" && post.visibility === "public");
						return (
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
											{statusLabel(post.status, m)}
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
												{statusLabel(post.status, m)}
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
										</div>
										<h2 className="display-title mt-2 truncate text-lg font-bold text-(--ink)">
											{post.title || post.slug}
										</h2>
										<p className="mt-1 font-mono text-xs text-(--ink-soft)">
											/{post.slug}
										</p>
										{post.reviewNote && (
											<p className="mt-2 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-xs leading-5 text-amber-100">
												{m.my_posts_review_note({ note: post.reviewNote })}
											</p>
										)}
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
												{m.my_posts_edit()}
											</Link>
										</Button>
										{post.status === "draft" && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												disabled={working === `submit:${post.slug}`}
												onClick={() => void submitForReview(post)}
											>
												{working === `submit:${post.slug}` ? (
													<Loader2
														className="animate-spin"
														aria-hidden="true"
													/>
												) : (
													<Send aria-hidden="true" />
												)}
												{m.my_posts_submit()}
											</Button>
										)}
										{(post.visibility === "public" ||
											Boolean(viewer?.isOwner)) && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												disabled={working === `visibility:${post.slug}`}
												onClick={() => void toggleVisibility(post)}
											>
												{working === `visibility:${post.slug}` && (
													<Loader2
														className="animate-spin"
														aria-hidden="true"
													/>
												)}
												{post.visibility === "public"
													? m.my_posts_make_private()
													: canPublic
														? m.my_posts_make_public()
														: m.my_posts_make_public()}
											</Button>
										)}
										{canDelete && (
											<Button
												type="button"
												size="sm"
												variant="outline"
												className="border-red-400/40 text-red-300 hover:bg-red-500/10 hover:text-red-200"
												onClick={() => setDeleteTarget(post)}
											>
												<Trash2 aria-hidden="true" />
												{m.blog_manage_delete()}
											</Button>
										)}
									</div>
								</div>
							</Card>
						);
					})}
				</div>
			)}

			<Dialog
				open={Boolean(deleteTarget)}
				onOpenChange={(open) => {
					if (!open) setDeleteTarget(null);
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
							onClick={() => setDeleteTarget(null)}
						>
							{m.blog_manage_delete_cancel()}
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={Boolean(
								deleteTarget && working === `delete:${deleteTarget.slug}`,
							)}
							onClick={() => void confirmDelete()}
						>
							{deleteTarget && working === `delete:${deleteTarget.slug}` && (
								<Loader2 className="animate-spin" aria-hidden="true" />
							)}
							{m.blog_manage_delete_confirm()}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}
