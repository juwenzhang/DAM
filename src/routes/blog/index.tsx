import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "#/components/layout/PageHeader";
import { BlogListSkeleton } from "#/components/layout/RouteStates";
import { StatStrip } from "#/components/layout/StatStrip";
import { BlogList } from "#/features/blog/components";
import { getPosts } from "#/features/blog/server";
import { jsonLdBreadcrumb, jsonLdItemList, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/blog/")({
	head: ({ loaderData }) => {
		const count = loaderData?.length ?? 0;
		const description =
			"浏览 luhanxin 的技术博客：前端工程、React 与 TanStack、Rust、全栈开发与实验日志。共 " +
			`${count} 篇持续更新的技术笔记与实验记录。`;
		return pageHead({
			title: "博客 | DAM — luhanxin 的技术笔记与实验日志",
			description,
			path: "/blog",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "博客", path: "/blog" },
				]),
				jsonLdItemList(
					"luhanxin 的技术博客",
					(loaderData ?? []).map((post) => ({
						name: post.title,
						path: `/blog/${post.slug}`,
						description: post.description,
					})),
				),
			],
		});
	},
	loader: async () => getPosts(),
	pendingComponent: BlogListSkeleton,
	component: BlogIndex,
});

function BlogIndex() {
	const posts = Route.useLoaderData();
	const tagCount = new Set(posts.flatMap((post) => post.tags)).size;
	const stats = [
		["文章数", `${posts.length}`],
		["标签数", `${tagCount}`],
		["最近更新", posts[0]?.date ?? "—"],
	] as const;

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker="Transmission Log"
				title="博客"
				sub={
					<>
						{posts.length} 条日志
						<span className="mx-2 text-(--sakura-deep)">/</span>
						技术笔记与实验记录
					</>
				}
			/>
			<StatStrip items={stats} delay={140} />
			<main className="rise-in mt-10" style={{ animationDelay: "180ms" }}>
				<BlogList posts={posts} />
			</main>
		</div>
	);
}
