import { createFileRoute, notFound } from "@tanstack/react-router";
import {
	BlogDetailSkeleton,
	BlogNotFound,
} from "#/components/layout/RouteStates";
import { PostDetail } from "#/features/blog/components";
import { getPostBySlug } from "#/features/blog/server";
import { jsonLdBlogPosting, jsonLdBreadcrumb, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/blog/$slug")({
	loader: async ({ params }) => {
		const post = await getPostBySlug({ data: params.slug });
		if (!post) throw notFound();
		return post;
	},
	head: ({ loaderData, params }) => {
		if (!loaderData) {
			return pageHead({
				title: "日志不存在 | DAM",
				description: "这篇日志可能已被移动或删除。",
				path: `/blog/${params.slug}`,
				noIndex: true,
				canonical: false,
			});
		}
		const post = loaderData;
		return pageHead({
			title: `${post.title} | DAM`,
			description:
				post.description ||
				`luhanxin 的技术日志「${post.title}」，记录前端与全栈开发实践。`,
			path: `/blog/${post.slug}`,
			type: "article",
			image: post.coverImage || undefined,
			imageAlt: post.title,
			article: {
				publishedTime: post.date,
				modifiedTime: post.date,
				section: "技术博客",
			},
			jsonLd: [
				jsonLdBlogPosting(post),
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "博客", path: "/blog" },
					{ name: post.title, path: `/blog/${post.slug}` },
				]),
			],
		});
	},
	notFoundComponent: BlogNotFound,
	pendingComponent: BlogDetailSkeleton,
	component: BlogDetail,
});

function BlogDetail() {
	const post = Route.useLoaderData();
	return <PostDetail post={post} />;
}
