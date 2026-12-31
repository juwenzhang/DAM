import {
	localizedPostDescription,
	localizedPostTitle,
} from "@dam/domain/blog/post";
import { createFileRoute } from "@tanstack/react-router";
import { BlogTabs } from "#/components/layout/BlogTabs";
import { PageHeader } from "#/components/layout/PageHeader";
import { BlogListSkeleton } from "#/components/layout/RouteStates";
import { StatStrip } from "#/components/layout/StatStrip";
import { useM } from "#/lib/locale";
import { jsonLdBreadcrumb, jsonLdItemList, pageHead } from "#/lib/seo";
import { BlogBrowser } from "#/modules/blog/web/components";
import { searchPostsFn } from "#/modules/blog/web/functions/read.functions";
import { m } from "#/paraglide/messages";
import { getLocale } from "#/paraglide/runtime";

export const Route = createFileRoute("/blog/")({
	// 搜索/筛选是纯客户端局部状态（与文章管理页一致），不写 URL、不触发路由 loader 重跑
	loader: async () => searchPostsFn({ data: {} }),
	head: ({ loaderData }) => {
		const locale = getLocale();
		const posts = loaderData?.posts ?? [];
		const totalPublished = loaderData?.totalPublished ?? posts.length;
		const description = m.blog_meta_description({
			count: `${totalPublished}`,
		});
		return pageHead({
			title: m.blog_meta_title(),
			description,
			path: "/blog",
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
			<BlogTabs active="posts" />
			<StatStrip items={stats} delay={140} />
			<main className="rise-in mt-10" style={{ animationDelay: "180ms" }}>
				<BlogBrowser initialResult={result} />
			</main>
		</div>
	);
}
