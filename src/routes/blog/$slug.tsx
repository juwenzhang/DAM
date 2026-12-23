import { createFileRoute, notFound } from "@tanstack/react-router";
import {
	BlogDetailSkeleton,
	BlogNotFound,
} from "#/components/layout/RouteStates";
import { jsonLdBlogPosting, jsonLdBreadcrumb, pageHead } from "#/lib/seo";
import {
	localizedPostDescription,
	localizedPostTitle,
} from "#/modules/blog/domain/post";
import { PostDetail } from "#/modules/blog/web/components";
import { getPostBySlug } from "#/modules/blog/web/functions/read.functions";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";
import { getLocale } from "#/paraglide/runtime";

export const Route = createFileRoute("/blog/$slug")({
	loader: async ({ params }) => {
		const post = await getPostBySlug({ data: params.slug });
		if (!post) throw notFound();
		return post;
	},
	head: ({ loaderData, params, matches }) => {
		if (!loaderData) {
			return pageHead({
				title: m.blog_post_not_found_title(),
				description: m.blog_post_not_found_description(),
				path: `/blog/${params.slug}`,
				noIndex: true,
				canonical: false,
			});
		}
		const locale = getLocale();
		const post = loaderData;
		const profile = profileFromMatches(matches);
		const title = localizedPostTitle(post, locale);
		const description =
			localizedPostDescription(post, locale) ||
			m.blog_post_fallback_description({ title });
		return pageHead({
			title: `${title} | DAM`,
			description,
			path: `/blog/${post.slug}`,
			type: "article",
			noIndex: post.visibility === "private",
			image: post.coverImage || undefined,
			imageAlt: title,
			article: {
				publishedTime: post.date,
				modifiedTime: post.date,
				section: m.blog_post_section(),
				author: profile.github || profile.name,
			},
			jsonLd: [
				jsonLdBlogPosting(
					{
						...post,
						title,
						description,
					},
					profile,
				),
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_blog(), path: "/blog" },
					{ name: title, path: `/blog/${post.slug}` },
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
