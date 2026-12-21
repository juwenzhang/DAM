import { Link } from "@tanstack/react-router";
import {
	ArrowLeft,
	Check,
	Copy,
	Eye,
	Github,
	Loader2,
	LockKeyhole,
	MoveRight,
	PenLine,
	RefreshCw,
	Share2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { MarkdownContent } from "#/components/markdown-content";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { PROFILE } from "#/data/profile";
import { useViewer } from "#/features/auth/use-viewer";
import { useLocale, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import type { Post, PostMeta } from "./index";
import { localizedPostDescription, localizedPostTitle } from "./index";
import { McpArticleHint } from "./mcp-hint";
import { recordPostViewFn } from "./server";
import { createShareLinkFn } from "./share.functions";
import { ArticleToc } from "./toc";

export interface ShareBannerInfo {
	sharerName: string | null;
	remainingUses: number;
	maxUses: number;
	expiresAt: string;
}

function TagRow({ tags }: { tags: string[] }) {
	if (tags.length === 0) return null;
	return (
		<div className="flex flex-wrap items-center gap-2">
			{tags.map((tag) => (
				<Badge
					key={tag}
					variant="outline"
					className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.7rem] tracking-[0.12em] text-(--sakura) uppercase"
				>
					{tag}
				</Badge>
			))}
		</div>
	);
}

export function PostCard({ post }: { post: PostMeta }) {
	const m = useM();
	const locale = useLocale();
	const title = localizedPostTitle(post, locale);
	const description = localizedPostDescription(post, locale);

	return (
		<Card className="feature-card island-shell hud-corners group rounded-2xl">
			<Link
				to="/blog/$slug"
				params={{ slug: post.slug }}
				preload="intent"
				className="block p-5 no-underline md:p-6"
			>
				<div
					className={cn(
						"grid gap-5",
						post.coverImage &&
							"md:grid-cols-[minmax(0,15rem)_minmax(0,1fr)] md:items-center",
					)}
				>
					{post.coverImage && (
						<div className="overflow-hidden rounded-xl border border-(--line) bg-(--chip-bg)">
							<img
								src={post.coverImage}
								alt=""
								width={1200}
								height={630}
								loading="lazy"
								decoding="async"
								className="aspect-[1200/630] w-full object-cover transition-transform duration-500 group-hover:scale-[1.04]"
							/>
						</div>
					)}
					<div className="min-w-0">
						<div className="flex flex-wrap items-center justify-between gap-3">
							<div className="flex items-center gap-3">
								<time
									dateTime={post.date}
									className="font-mono text-xs text-(--sakura)"
								>
									{post.date}
								</time>
								<span className="inline-flex items-center gap-1 font-mono text-xs text-(--ink-soft)">
									<Eye size={12} aria-hidden="true" />
									{m.blog_views({ count: `${post.viewCount ?? 0}` })}
								</span>
							</div>
							<TagRow tags={post.tags} />
						</div>
						<h3 className="display-title mt-4 text-xl font-bold text-(--ink) transition-colors group-hover:text-(--blush)">
							{title}
						</h3>
						<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
							{description}
						</p>
						<span className="mt-5 inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura)">
							{m.blog_read_post()}
							<MoveRight
								size={14}
								aria-hidden="true"
								className="transition-transform group-hover:translate-x-1"
							/>
						</span>
					</div>
				</div>
			</Link>
			<McpArticleHint slug={post.slug} title={title} variant="card" />
		</Card>
	);
}

export function BlogList({
	posts,
	locale,
}: {
	posts: PostMeta[];
	locale: string;
}) {
	const m = useM();

	if (posts.length === 0) {
		return (
			<div className="island-shell hud-corners rounded-2xl p-10 text-center">
				<p className="display-title text-lg font-bold text-(--ink)">
					{m.blog_empty_title()}
				</p>
				<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
					{m.blog_empty_body()}
				</p>
			</div>
		);
	}

	return (
		<ul className="space-y-5">
			{posts.map((post) => (
				<li key={`${post.slug}-${locale}`}>
					<PostCard post={post} />
				</li>
			))}
		</ul>
	);
}

export function PostDetail({
	post,
	share,
}: {
	post: Post;
	share?: ShareBannerInfo;
}) {
	const m = useM();
	const locale = useLocale();
	const { data: viewer, isPending: viewerPending } = useViewer();
	const title = localizedPostTitle(post, locale);
	const description = localizedPostDescription(post, locale);

	const [liveViews, setLiveViews] = useState<number | null>(null);
	const [shareOpen, setShareOpen] = useState(false);
	const [shareLoading, setShareLoading] = useState(false);
	const [shareLink, setShareLink] = useState<{
		path: string;
		maxUses: number;
		remainingUses: number;
		expiresAt: string;
	} | null>(null);
	const [shareError, setShareError] = useState<string | null>(null);
	const [copied, setCopied] = useState(false);
	const shareInputRef = useRef<HTMLInputElement | null>(null);

	const views = liveViews ?? post.viewCount ?? 0;
	const shareUrl = shareLink
		? `${typeof window !== "undefined" ? window.location.origin : ""}${shareLink.path}`
		: "";

	useEffect(() => {
		let cancelled = false;
		try {
			const key = `dam:viewed:${post.slug}`;
			if (window.sessionStorage.getItem(key)) return;
			window.sessionStorage.setItem(key, "1");
		} catch {
			// sessionStorage 不可用时仍上报一次
		}
		void recordPostViewFn({ data: { slug: post.slug } })
			.then((result) => {
				if (!cancelled && typeof result.viewCount === "number") {
					setLiveViews(result.viewCount);
				}
			})
			.catch(() => {
				// 阅读数上报失败不影响阅读
			});
		return () => {
			cancelled = true;
		};
	}, [post.slug]);

	async function createShareLink() {
		setShareLoading(true);
		setShareError(null);
		setCopied(false);
		try {
			const result = await createShareLinkFn({ data: { slug: post.slug } });
			setShareLink({
				path: result.path,
				maxUses: result.maxUses,
				remainingUses: result.remainingUses,
				expiresAt: result.expiresAt,
			});
		} catch (shareErrorValue) {
			setShareError(
				shareErrorValue instanceof Error
					? shareErrorValue.message
					: m.blog_share_error(),
			);
		} finally {
			setShareLoading(false);
		}
	}

	function handleShareClick() {
		setShareOpen(true);
		setShareError(null);
		setCopied(false);
		if (!viewer?.signedIn) return;
		if (shareLink) return;
		void createShareLink();
	}

	async function handleCopyShareLink() {
		if (!shareUrl) return;
		try {
			await navigator.clipboard.writeText(shareUrl);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 1800);
		} catch {
			shareInputRef.current?.focus();
			shareInputRef.current?.select();
		}
	}

	return (
		<article className="page-wrap pt-14 pb-24">
			{share && (
				<div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-(--line-strong) bg-(--chip-bg) px-4 py-3">
					<div className="flex h-9 w-9 items-center justify-center rounded-xl border border-(--chip-line) bg-(--bg) text-(--sakura)">
						<Share2 size={16} aria-hidden="true" />
					</div>
					<div className="min-w-0 flex-1">
						<p className="text-sm font-medium text-(--ink)">
							{share.sharerName
								? m.blog_share_banner({ name: share.sharerName })
								: m.blog_share_banner_generic()}
						</p>
						<p className="mt-0.5 font-mono text-[0.68rem] text-(--ink-soft)">
							{m.blog_share_remaining({
								remaining: `${share.remainingUses}`,
								max: `${share.maxUses}`,
							})}
							<span className="mx-1.5">·</span>
							{m.blog_share_expires({
								date: new Date(share.expiresAt).toLocaleDateString(),
							})}
						</p>
					</div>
				</div>
			)}

			<Link
				to="/blog"
				preload="intent"
				className="inline-flex items-center gap-1.5 font-mono text-xs text-(--ink-soft) no-underline hover:text-(--sakura)"
			>
				<ArrowLeft size={14} aria-hidden="true" />
				{m.blog_back_list()}
			</Link>

			<header className="mt-6">
				<div className="flex flex-wrap items-center justify-between gap-3">
					<time
						dateTime={post.date}
						className="font-mono text-xs text-(--sakura)"
					>
						{post.date}
					</time>
					<div className="flex flex-wrap items-center gap-2">
						<TagRow tags={post.tags} />
						<McpArticleHint slug={post.slug} title={title} />
						<Button
							type="button"
							size="xs"
							variant="outline"
							disabled={viewerPending}
							onClick={handleShareClick}
						>
							<Share2 aria-hidden="true" />
							{m.blog_share_button()}
						</Button>
						{viewer?.isOwner && (
							<Button asChild size="xs" variant="outline">
								<Link
									to="/blog/edit/$slug"
									params={{ slug: post.slug }}
									preload="intent"
								>
									<PenLine aria-hidden="true" />
									{m.blog_edit()}
								</Link>
							</Button>
						)}
					</div>
				</div>
				<h1 className="display-title mt-4 text-3xl leading-tight font-bold text-(--ink) md:text-5xl">
					{title}
				</h1>
				{description && (
					<div className="mt-5 rounded-xl border border-(--line) bg-(--chip-bg) p-4">
						<p className="island-kicker">TL;DR</p>
						<p className="mt-2 text-base leading-8 text-(--ink-soft)">
							{description}
						</p>
					</div>
				)}
				<p className="mt-4 font-mono text-[0.7rem] text-(--ink-soft)">
					{m.blog_author_label()}{" "}
					<Link
						to="/about"
						preload="intent"
						className="text-(--sakura) no-underline hover:text-(--blush)"
					>
						{PROFILE.name}
					</Link>
					<span className="mx-1.5 text-(--sakura-deep)">{"//"}</span>
					{m.blog_published_label()}{" "}
					<time dateTime={post.date}>{post.date}</time>
					<span className="mx-1.5 text-(--sakura-deep)">{"//"}</span>
					<span className="inline-flex items-center gap-1 align-middle">
						<Eye size={12} aria-hidden="true" />
						{m.blog_views({ count: `${views}` })}
					</span>
				</p>
				{post.coverImage && (
					<figure className="hud-corners mt-8 overflow-hidden rounded-2xl border border-(--line) bg-(--chip-bg)">
						<img
							src={post.coverImage}
							alt={title}
							width={1200}
							height={630}
							decoding="async"
							className="aspect-[1200/630] w-full object-cover"
						/>
					</figure>
				)}
				<hr className="neon-line mt-8" />
			</header>

			<div
				className={cn(
					"mt-10 grid gap-10",
					post.toc.length > 0 && "xl:grid-cols-[minmax(0,1fr)_15rem]",
				)}
			>
				<div className="min-w-0">
					<ArticleToc items={post.toc} variant="mobile" />
					{post.html ? <MarkdownContent html={post.html} /> : null}
					{post.restricted && (
						<div className="island-shell hud-corners mt-10 rounded-2xl p-8 text-center md:p-10">
							<div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
								<LockKeyhole size={26} aria-hidden="true" />
							</div>
							<h2 className="display-title mt-5 text-2xl font-bold text-(--ink)">
								{m.blog_login_to_read_title()}
							</h2>
							<p className="mx-auto mt-3 max-w-md text-sm leading-7 text-(--ink-soft)">
								{m.blog_login_to_read_desc()}
							</p>
							<div className="mt-6 flex flex-wrap items-center justify-center gap-3">
								<Button asChild size="lg">
									<a
										href={`/api/auth/github?redirect=${encodeURIComponent(`/blog/${post.slug}`)}`}
									>
										<Github size={18} aria-hidden="true" />
										{m.auth_github_login()}
									</a>
								</Button>
							</div>
						</div>
					)}
				</div>
				<ArticleToc items={post.toc} variant="desktop" />
			</div>

			<Dialog
				open={shareOpen}
				onOpenChange={(open) => {
					setShareOpen(open);
					if (!open) setCopied(false);
				}}
			>
				<DialogContent>
					{!viewer?.signedIn ? (
						<>
							<DialogTitle>{m.blog_share_login_title()}</DialogTitle>
							<DialogDescription className="mt-2 leading-7">
								{m.blog_share_login_desc()}
							</DialogDescription>
							<div className="mt-6 flex flex-wrap justify-end gap-2">
								<Button
									type="button"
									variant="outline"
									onClick={() => setShareOpen(false)}
								>
									{m.blog_share_close()}
								</Button>
								<Button asChild>
									<a
										href={`/api/auth/github?redirect=${encodeURIComponent(`/blog/${post.slug}`)}`}
									>
										<Github aria-hidden="true" />
										{m.blog_share_login_cta()}
									</a>
								</Button>
							</div>
						</>
					) : (
						<>
							<DialogTitle>{m.blog_share_dialog_title()}</DialogTitle>
							<DialogDescription className="mt-2 leading-7">
								{m.blog_share_dialog_desc()}
							</DialogDescription>
							{shareLoading && (
								<div className="mt-5 flex items-center gap-2 text-sm text-(--ink-soft)">
									<Loader2 className="animate-spin" aria-hidden="true" />
									{m.blog_share_creating()}
								</div>
							)}
							{shareError && (
								<p className="mt-4 text-sm text-red-300">{shareError}</p>
							)}
							{shareLink && !shareLoading && (
								<div className="mt-5 space-y-4">
									<div>
										<label
											htmlFor="share-link-input"
											className="mb-1.5 block text-xs font-medium text-(--ink-soft)"
										>
											{m.blog_share_link_label()}
										</label>
										<input
											id="share-link-input"
											ref={shareInputRef}
											readOnly
											value={shareUrl}
											onFocus={(event) => event.currentTarget.select()}
											className="w-full rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 font-mono text-xs text-(--ink) outline-none focus:border-(--sakura)"
										/>
									</div>
									<p className="font-mono text-[0.68rem] text-(--ink-soft)">
										{m.blog_share_remaining({
											remaining: `${shareLink.remainingUses}`,
											max: `${shareLink.maxUses}`,
										})}
										<span className="mx-1.5">·</span>
										{m.blog_share_expires({
											date: new Date(shareLink.expiresAt).toLocaleDateString(),
										})}
									</p>
									<div className="flex flex-wrap justify-end gap-2">
										<Button
											type="button"
											variant="outline"
											onClick={() => void createShareLink()}
										>
											<RefreshCw aria-hidden="true" />
											{m.blog_share_regenerate()}
										</Button>
										<Button
											type="button"
											onClick={() => void handleCopyShareLink()}
										>
											{copied ? (
												<Check aria-hidden="true" />
											) : (
												<Copy aria-hidden="true" />
											)}
											{copied ? m.blog_share_copied() : m.blog_share_copy()}
										</Button>
									</div>
								</div>
							)}
							{!shareLink && !shareLoading && shareError && (
								<div className="mt-5 flex justify-end">
									<Button
										type="button"
										variant="outline"
										onClick={() => void createShareLink()}
									>
										<RefreshCw aria-hidden="true" />
										{m.blog_share_regenerate()}
									</Button>
								</div>
							)}
							<div className="mt-4 flex justify-end">
								<Button
									type="button"
									variant="ghost"
									size="sm"
									onClick={() => setShareOpen(false)}
								>
									{m.blog_share_close()}
								</Button>
							</div>
						</>
					)}
				</DialogContent>
			</Dialog>
		</article>
	);
}
