import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Check, Eye, Loader2, X } from "lucide-react";
import { useState } from "react";
import { AuthGate, OwnerOnlyNotice } from "#/components/auth/AuthGate";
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
	listPendingReviewsFn,
	reviewPostFn,
} from "#/features/blog/review.functions";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/blog/review")({
	head: () =>
		pageHead({
			title: `${m.review_title()} | DAM`,
			description: m.review_sub(),
			path: "/blog/review",
			noIndex: true,
		}),
	loader: async () => listPendingReviewsFn(),
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: ReviewPage,
});

type PendingPost = {
	slug: string;
	title: string;
	date: string;
	updatedAt: string;
	tags: string[];
	visibility: "public" | "private";
	submittedAt: string | null;
	reviewNote: string | null;
	collaborators?: Array<{ login: string; name: string }>;
};

function ReviewPage() {
	const m = useM();
	const router = useRouter();
	const data = Route.useLoaderData();
	const [working, setWorking] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [notice, setNotice] = useState<string | null>(null);
	const [rejectTarget, setRejectTarget] = useState<PendingPost | null>(null);
	const [rejectNote, setRejectNote] = useState("");

	const approve = async (post: PendingPost) => {
		setWorking(`approve:${post.slug}`);
		setError(null);
		setNotice(null);
		try {
			await reviewPostFn({
				data: { slug: post.slug, action: "approve" },
			});
			setNotice(m.review_approved_notice({ title: post.title }));
			await router.invalidate();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : m.review_error());
		} finally {
			setWorking(null);
		}
	};

	const reject = async () => {
		if (!rejectTarget) return;
		setWorking(`reject:${rejectTarget.slug}`);
		setError(null);
		setNotice(null);
		try {
			await reviewPostFn({
				data: {
					slug: rejectTarget.slug,
					action: "reject",
					note: rejectNote.trim() || undefined,
				},
			});
			setNotice(m.review_rejected_notice({ title: rejectTarget.title }));
			setRejectTarget(null);
			setRejectNote("");
			await router.invalidate();
		} catch (cause) {
			setError(cause instanceof Error ? cause.message : m.review_error());
		} finally {
			setWorking(null);
		}
	};

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.review_kicker()}
				title={m.review_title()}
				sub={m.review_sub()}
			/>
			<div className="mt-10">
				<AuthGate>
					{!data.allowed ? (
						<OwnerOnlyNotice />
					) : (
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
							{data.posts.length === 0 ? (
								<Card className="island-shell hud-corners rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
									{m.review_empty()}
								</Card>
							) : (
								data.posts.map((rawPost) => {
									const post = rawPost as PendingPost;
									const submitTime = post.submittedAt
										? post.submittedAt.slice(0, 16).replace("T", " ")
										: post.updatedAt.slice(0, 10);
									return (
										<Card
											key={post.slug}
											className="island-shell hud-corners rounded-2xl p-5"
										>
											<div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
												<div className="min-w-0 flex-1">
													<div className="flex flex-wrap items-center gap-2">
														<Badge
															variant="outline"
															className="border-sky-400/40 bg-sky-500/10 font-mono text-[0.62rem] text-sky-200"
														>
															{m.editor_status_pending_review()}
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
															{m.review_submitted_at({
																date: `${submitTime} UTC`,
															})}
														</span>
													</div>
													<h2 className="display-title mt-2 text-lg font-bold text-(--ink)">
														{post.title || post.slug}
													</h2>
													<p className="mt-1 font-mono text-xs text-(--ink-soft)">
														/{post.slug}
													</p>
													{post.collaborators &&
														post.collaborators.length > 0 && (
															<p className="mt-2 text-xs text-(--ink-soft)">
																{post.collaborators
																	.map((person) => person.name)
																	.join(" · ")}
															</p>
														)}
													{post.tags.length > 0 && (
														<div className="mt-2 flex flex-wrap gap-1.5">
															{post.tags.map((tag) => (
																<Badge
																	key={tag}
																	variant="outline"
																	className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--ink-soft)"
																>
																	{tag}
																</Badge>
															))}
														</div>
													)}
												</div>
												<div className="flex flex-wrap items-center gap-2 md:justify-end">
													<Button asChild size="sm" variant="outline">
														<Link
															to="/blog/edit/$slug"
															params={{ slug: post.slug }}
															preload="intent"
														>
															<Eye aria-hidden="true" />
															{m.blog_manage_view()}
														</Link>
													</Button>
													<Button
														type="button"
														size="sm"
														disabled={Boolean(working)}
														onClick={() => void approve(post)}
													>
														{working === `approve:${post.slug}` ? (
															<Loader2
																className="animate-spin"
																aria-hidden="true"
															/>
														) : (
															<Check aria-hidden="true" />
														)}
														{m.review_approve()}
													</Button>
													<Button
														type="button"
														size="sm"
														variant="outline"
														className="border-red-400/40 text-red-300 hover:bg-red-500/10"
														disabled={Boolean(working)}
														onClick={() => {
															setRejectNote("");
															setRejectTarget(post);
														}}
													>
														<X aria-hidden="true" />
														{m.review_reject()}
													</Button>
												</div>
											</div>
										</Card>
									);
								})
							)}
						</div>
					)}
				</AuthGate>
			</div>

			<Dialog
				open={Boolean(rejectTarget)}
				onOpenChange={(open) => {
					if (!open) setRejectTarget(null);
				}}
			>
				<DialogContent>
					<DialogTitle>{m.review_reject_title()}</DialogTitle>
					<DialogDescription className="mt-2 leading-7">
						{m.review_reject_desc({
							title: rejectTarget?.title || rejectTarget?.slug || "",
						})}
					</DialogDescription>
					<label className="mt-4 block">
						<span className="island-kicker mb-2 block">
							{m.review_note_label()}
						</span>
						<textarea
							value={rejectNote}
							onChange={(event) => setRejectNote(event.target.value)}
							rows={4}
							maxLength={1000}
							placeholder={m.review_note_placeholder()}
							className="w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none focus:border-(--sakura)"
						/>
					</label>
					<div className="mt-5 flex justify-end gap-2">
						<Button
							type="button"
							variant="outline"
							disabled={Boolean(working)}
							onClick={() => setRejectTarget(null)}
						>
							{m.common_cancel()}
						</Button>
						<Button
							type="button"
							variant="destructive"
							disabled={Boolean(working)}
							onClick={() => void reject()}
						>
							{working?.startsWith("reject:") && (
								<Loader2 className="animate-spin" aria-hidden="true" />
							)}
							{m.review_reject_submit()}
						</Button>
					</div>
				</DialogContent>
			</Dialog>
		</div>
	);
}
