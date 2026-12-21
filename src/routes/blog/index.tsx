import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "#/components/layout/PageHeader";
import { BlogListSkeleton } from "#/components/layout/RouteStates";
import { StatStrip } from "#/components/layout/StatStrip";
import { BlogFilters, BlogList } from "#/features/blog/components";
import {
	localizedPostDescription,
	localizedPostTitle,
} from "#/features/blog/index";
import { searchPostsFn } from "#/features/blog/server";
import { useLocale, useM } from "#/lib/locale";
import { jsonLdBreadcrumb, jsonLdItemList, pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";
import { getLocale } from "#/paraglide/runtime";

interface BlogSearch {
	q?: string;
	tag?: string;
	collaborator?: string;
}

export const Route = createFileRoute("/blog/")({
	validateSearch: (search: Record<string, unknown>): BlogSearch => {
		const read = (key: string) =>
			typeof search[key] === "string"
				? (search[key] as string).trim().slice(0, 80) || undefined
				: undefined;
		return {
			q: read("q"),
			tag: read("tag"),
			collaborator: read("collaborator"),
		};
	},
	loaderDeps: ({ search }) => ({
		q: search.q ?? "",
		tag: search.tag ?? "",
		collaborator: search.collaborator ?? "",
	}),
	loader: async ({ deps }) => searchPostsFn({ data: deps }),
	head: ({ loaderData }) => {
		const locale = getLocale();
		const posts = loaderData?.posts ?? [];
		const totalPublished = loaderData?.totalPublished ?? posts.length;
		const hasFilter = Boolean(
			loaderData?.query.q ||
				loaderData?.query.tag ||
				loaderData?.query.collaborator,
		);
		const description = m.blog_meta_description({
			count: `${totalPublished}`,
		});
		return pageHead({
			title: m.blog_meta_title(),
			description,
			path: "/blog",
			noIndex: hasFilter,
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_blog(), path: "/blog" },
				]),
				jsonLdItemList(
					m.blog_item_list_name(),
					posts.map((post) => ({
						name: localizedPostTitle(post, locale),
						path: `/blog/${post.slug}`,
						description: localizedPostDescription(post, locale),
					})),
				),
			],
		});
	},
	pendingComponent: BlogListSkeleton,
	component: BlogIndex,
});

function BlogIndex() {
	const m = useM();
	const locale = useLocale();
	const result = Route.useLoaderData();
	const posts = result.posts;
	const stats = [
		{
			label: m.blog_stat_posts(),
			value: `${result.totalPublished}`,
			icon: "folder-content",
		},
		{
			label: m.blog_stat_tags(),
			value: `${result.tags.length}`,
			icon: "label",
		},
		{
			label: m.blog_stat_updated(),
			value: posts[0]?.date ?? "—",
			icon: "folder-event",
		},
	];

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.blog_kicker()}
				title={m.blog_title()}
				sub={
					<>
						{m.blog_sub_count({ count: `${result.totalPublished}` })}
						<span className="mx-2 text-(--sakura-deep)">/</span>
						{m.blog_sub_desc()}
					</>
				}
			/>
			<StatStrip items={stats} delay={140} />
			<main
				className="rise-in mt-10 space-y-6"
				style={{ animationDelay: "180ms" }}
			>
				<BlogFilters result={result} />
				<BlogList posts={posts} locale={locale} />
			</main>
		</div>
	);
}
