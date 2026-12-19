import { Link } from "@tanstack/react-router";
import { ArrowLeft, MoveRight } from "lucide-react";
import { MarkdownContent } from "#/components/markdown-content";
import { Badge } from "#/components/ui/badge";
import { Card } from "#/components/ui/card";
import { PROFILE } from "#/data/profile";
import { useLocale, useM } from "#/lib/locale";
import type { Post, PostMeta } from "./index";
import { localizedPostDescription, localizedPostTitle } from "./index";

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
				className="block p-6 no-underline md:p-7"
			>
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
					<TagRow tags={post.tags} />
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
				<hr className="neon-line mt-8" />
			</header>

			<MarkdownContent html={post.html} className="mt-10" />
		</article>
	);
}
