import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
	ArrowLeft,
	Check,
	Copy,
	Eye,
	Flame,
	Github,
	Loader2,
	LockKeyhole,
	MoveRight,
	PenLine,
	RefreshCw,
	Search,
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
import { useLocale, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import { useViewer } from "#/modules/auth/web/use-viewer";
import type {
	Post,
	PostCollaboratorView,
	PostMeta,
} from "#/modules/blog/domain/post";
import {
	localizedPostDescription,
	localizedPostTitle,
	resolvePostCollaborators,
} from "#/modules/blog/domain/post";
import {
	recordPostViewFn,
	recordSearchTermFn,
	searchPostsFn,
} from "#/modules/blog/web/functions/read.functions";
import { createShareLinkFn } from "#/modules/blog/web/functions/share.functions";
import { McpArticleHint } from "#/modules/mcp/web/mcp-hint";
import { imagekitUrl } from "#/modules/media/domain/imagekit-paths";
import { useSiteProfile } from "#/modules/site/web/profile-context";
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

export function CollaboratorRow({
	collaborators,
	interactive = false,
}: {
	collaborators?: PostCollaboratorView[];
	interactive?: boolean;
}) {
	const m = useM();
	const profile = useSiteProfile();
	const list = resolvePostCollaborators(
		{ collaborators },
		{
			login: profile.handle,
			name: profile.name,
			avatarUrl: imagekitUrl("dam-site/avatar.webp"),
			role: "author",
		},
	);
	if (list.length === 0) return null;
	return (
		<div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
			{list.map((person) => {
				const label = (
					<>
						<span className="inline-flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full border border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] text-(--sakura)">
							{person.avatarUrl ? (
								<img
									src={person.avatarUrl}
									alt=""
									width={24}
									height={24}
									loading="lazy"
									referrerPolicy="no-referrer"
									className="h-full w-full object-cover"
								/>
							) : (
								person.name.slice(0, 1).toUpperCase()
							)}
						</span>
						<span className="text-[0.72rem] text-(--ink-soft)">
							{person.name}
						</span>
						<span className="font-mono text-[0.58rem] text-(--sakura-deep)">
							{person.role === "author"
								? m.blog_author_label()
								: m.blog_collaborator_label()}
						</span>
					</>
				);
				return (
					<span
						key={`${person.login}-${person.role}`}
						className="inline-flex items-center gap-1.5"
						title={interactive ? `@${person.login}` : undefined}
					>
						{label}
					</span>
				);
			})}
		</div>
	);
}

export interface BlogFilterQuery {
	q: string;
	tag: string;
	collaborator: string;
}

export interface BlogHotTerm {
	query: string;
	count: number;
}

export interface BlogFiltersProps {
	query: BlogFilterQuery;
	tags: string[];
	collaborators: Array<{
		login: string;
		name: string;
		avatarUrl: string | null;
	}>;
	hotTerms: BlogHotTerm[];
	total: number;
	totalPublished: number;
}

export interface BlogInitialResult extends BlogFiltersProps {
	posts: PostMeta[];
}

function BlogFilters({
	qValue,
	query,
	tags,
	collaborators,
	hotTerms,
	total,
	totalPublished,
	isFetching,
	onQChange,
	onTagChange,
	onCollaboratorChange,
	onClear,
	onHotTermClick,
}: {
	qValue: string;
	query: BlogFilterQuery;
	tags: string[];
	collaborators: BlogFiltersProps["collaborators"];
	hotTerms: BlogHotTerm[];
	total: number;
	totalPublished: number;
	isFetching: boolean;
	onQChange: (value: string) => void;
	onTagChange: (value: string) => void;
	onCollaboratorChange: (value: string) => void;
	onClear: () => void;
	onHotTermClick: (term: string) => void;
}) {
	const m = useM();
	const hasFilter = Boolean(
		query.q || query.tag || query.collaborator || qValue.trim(),
	);

	return (
		<Card className="island-shell hud-corners rounded-2xl p-4 md:p-5">
			<div className="flex flex-wrap items-center gap-3">
				<label className="relative min-w-[12rem] flex-1">
					<span className="sr-only">{m.blog_filter_search_label()}</span>
					<Search
						size={15}
						aria-hidden="true"
						className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-(--ink-soft)"
					/>
					<input
						value={qValue}
						onChange={(event) => onQChange(event.target.value)}
						placeholder={m.blog_filter_search_placeholder()}
						className="w-full rounded-xl border border-(--line) bg-(--chip-bg) py-2 pr-3 pl-9 text-sm text-(--ink) outline-none transition-colors placeholder:text-(--ink-soft)/60 focus:border-(--sakura)"
					/>
				</label>
				<select
					value={query.tag}
					onChange={(event) => onTagChange(event.target.value)}
					aria-label={m.blog_filter_tag_label()}
					className="rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none focus:border-(--sakura)"
				>
					<option value="">{m.blog_filter_all_tags()}</option>
					{tags.map((tag) => (
						<option key={tag} value={tag}>
							{tag}
						</option>
					))}
				</select>
				<select
					value={query.collaborator}
					onChange={(event) => onCollaboratorChange(event.target.value)}
					aria-label={m.blog_filter_collaborator_label()}
					className="rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-2 text-sm text-(--ink) outline-none focus:border-(--sakura)"
				>
					<option value="">{m.blog_filter_all_collaborators()}</option>
					{collaborators.map((person) => (
						<option key={person.login} value={person.login}>
							{person.name} (@{person.login})
						</option>
					))}
				</select>
				{hasFilter && (
					<Button type="button" size="sm" variant="outline" onClick={onClear}>
						{m.blog_filter_clear()}
					</Button>
				)}
			</div>
			{hotTerms.length > 0 && (
				<div className="mt-3 flex flex-wrap items-center gap-2">
					<span className="inline-flex items-center gap-1 font-mono text-[0.66rem] text-(--ink-soft)">
						<Flame size={12} aria-hidden="true" className="text-(--sakura)" />
						{m.blog_filter_hot_title()}
					</span>
					{hotTerms.map((term) => {
						const active = query.q === term.query;
						return (
							<button
								key={term.query}
								type="button"
								onClick={() => onHotTermClick(term.query)}
								className={cn(
									"inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.68rem] transition-colors",
									active
										? "border-(--sakura)/50 bg-(--sakura)/10 text-(--sakura)"
										: "border-(--chip-line) bg-(--chip-bg) text-(--ink-soft) hover:border-(--sakura-deep) hover:text-(--ink)",
								)}
							>
								{term.query}
								<span className="font-mono text-[0.58rem] opacity-70">
									{term.count}
								</span>
							</button>
						);
					})}
				</div>
			)}
			<div className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.68rem] text-(--ink-soft)">
				<span className="inline-flex items-center gap-2">
					{isFetching && (
						<Loader2 size={12} className="animate-spin" aria-hidden="true" />
					)}
					{hasFilter
						? m.blog_filter_result({
								count: `${total}`,
								total: `${totalPublished}`,
							})
						: m.blog_filter_total({ count: `${totalPublished}` })}
					{isFetching && (
						<span className="text-(--sakura)">{m.blog_filter_searching()}</span>
					)}
				</span>
				<span>{m.blog_filter_content_hint()}</span>
			</div>
		</Card>
	);
}

/**
 * 博客列表浏览器：筛选/搜索全部在客户端局部更新，不写 URL、不触发路由刷新；
 * 服务端按匹配度排序返回结果，只更新筛选区与文章列表。
 */
export function BlogBrowser({
	initialResult,
}: {
	initialResult: BlogInitialResult;
}) {
	const m = useM();
	const locale = useLocale();
	const [qInput, setQInput] = useState(initialResult.query.q);
	const [query, setQuery] = useState<BlogFilterQuery>(initialResult.query);
	const [hotTerms, setHotTerms] = useState<BlogHotTerm[]>(
		initialResult.hotTerms,
	);
	const [hydrated, setHydrated] = useState(false);
	const lastRecordedRef = useRef("");

	useEffect(() => {
		setHydrated(true);
	}, []);

	useEffect(() => {
		if (!hydrated) return;
		const term = query.q.trim();
		if (term.length < 2 || lastRecordedRef.current === term) return;
		lastRecordedRef.current = term;
		void recordSearchTermFn({ data: { q: term } })
			.then((result) => {
				if (result.recorded && result.hotTerms.length > 0) {
					setHotTerms(result.hotTerms);
				}
			})
			.catch(() => {
				// 热词记录失败不影响搜索
			});
	}, [hydrated, query.q]);

	useEffect(() => {
		const trimmed = qInput.trim();
		if (trimmed === query.q) return;
		const timer = window.setTimeout(() => {
			setQuery((prev) => ({ ...prev, q: trimmed }));
		}, 300);
		return () => window.clearTimeout(timer);
	}, [qInput, query.q]);

	const isInitialQuery =
		query.q === initialResult.query.q &&
		query.tag === initialResult.query.tag &&
		query.collaborator === initialResult.query.collaborator;

	const { data, isFetching } = useQuery({
		queryKey: ["blog-search", query.q, query.tag, query.collaborator],
		queryFn: () => searchPostsFn({ data: query }),
		initialData: isInitialQuery ? initialResult : undefined,
		enabled: hydrated && !isInitialQuery,
		placeholderData: keepPreviousData,
		staleTime: 30_000,
	});

	const result = data ?? initialResult;
	const isTyping = qInput.trim() !== query.q;
	const isLoading = isTyping || isFetching;

	return (
		<div className="space-y-6">
			<BlogFilters
				qValue={qInput}
				query={query}
				tags={result.tags}
				collaborators={result.collaborators}
				hotTerms={hotTerms}
				total={result.total}
				totalPublished={result.totalPublished}
				isFetching={isLoading}
				onQChange={setQInput}
				onTagChange={(tag) => setQuery((prev) => ({ ...prev, tag }))}
				onCollaboratorChange={(collaborator) =>
					setQuery((prev) => ({ ...prev, collaborator }))
				}
				onClear={() => {
					setQInput("");
					setQuery({ q: "", tag: "", collaborator: "" });
				}}
				onHotTermClick={(term) => {
					setQInput(term);
					setQuery((prev) => ({ ...prev, q: term }));
				}}
			/>
			<div className="relative" aria-busy={isLoading} aria-live="polite">
				{isLoading && (
					<div className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 overflow-hidden rounded-full bg-(--chip-bg)">
						<div className="h-full w-1/2 animate-pulse rounded-full bg-(--sakura)" />
					</div>
				)}
				<div
					className={cn(
						"transition-all duration-300 ease-out",
						isLoading
							? "pointer-events-none translate-y-0.5 scale-[0.995] opacity-40 blur-[1px] select-none"
							: "translate-y-0 scale-100 opacity-100 blur-0",
					)}
				>
					<BlogList posts={result.posts} locale={locale} />
				</div>
				{isLoading && (
					<div className="pointer-events-none absolute inset-0 z-10 flex items-start justify-center pt-12">
						<output className="island-shell flex items-center gap-2 rounded-full border border-(--chip-line) bg-(--surface)/90 px-4 py-2 text-xs text-(--sakura) shadow-lg backdrop-blur-sm">
							<Loader2 size={14} className="animate-spin" aria-hidden="true" />
							{m.blog_filter_searching()}
						</output>
					</div>
				)}
			</div>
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
						<div className="mt-3">
							<CollaboratorRow collaborators={post.collaborators} />
						</div>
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
				<div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
					<CollaboratorRow collaborators={post.collaborators} interactive />
					<span className="font-mono text-[0.7rem] text-(--ink-soft)">
						<span className="mx-1 text-(--sakura-deep)">{"//"}</span>
						{m.blog_published_label()}{" "}
						<time dateTime={post.date}>{post.date}</time>
						<span className="mx-1.5 text-(--sakura-deep)">{"//"}</span>
						<span className="inline-flex items-center gap-1 align-middle">
							<Eye size={12} aria-hidden="true" />
							{m.blog_views({ count: `${views}` })}
						</span>
					</span>
				</div>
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
