import { Link } from "@tanstack/react-router";
import {
	ArrowLeft,
	Github,
	LockKeyhole,
	MoveRight,
	PenLine,
} from "lucide-react";
import { MarkdownContent } from "#/components/markdown-content";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { PROFILE } from "#/data/profile";
import { useViewer } from "#/features/auth/use-viewer";
import { useLocale, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import type { Post, PostMeta } from "./index";
import { localizedPostDescription, localizedPostTitle } from "./index";
import { ArticleToc } from "./toc";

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
							<time
								dateTime={post.date}
								className="font-mono text-xs text-(--sakura)"
							>
								{post.date}
							</time>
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

export function PostDetail({ post }: { post: Post }) {
	const m = useM();
	const locale = useLocale();
	const { data: viewer } = useViewer();
	const title = localizedPostTitle(post, locale);
	const description = localizedPostDescription(post, locale);

	return (
		<article className="page-wrap pt-14 pb-24">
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
		</article>
	);
}
