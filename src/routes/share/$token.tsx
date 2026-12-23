import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, Share2 } from "lucide-react";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import {
	localizedPostDescription,
	localizedPostTitle,
} from "#/modules/blog/domain/post";
import { PostDetail } from "#/modules/blog/web/components";
import { getSharedPostFn } from "#/modules/blog/web/functions/share.functions";
import { m } from "#/paraglide/messages";
import { getLocale } from "#/paraglide/runtime";

export const Route = createFileRoute("/share/$token")({
	loader: async ({ params }) => {
		return getSharedPostFn({ data: { token: params.token } });
	},
	head: ({ loaderData, params }) => {
		if (loaderData?.status === "ok") {
			const locale = getLocale();
			const title = localizedPostTitle(loaderData.post, locale);
			const description = localizedPostDescription(loaderData.post, locale);
			return pageHead({
				title: `${title} | DAM`,
				description,
				path: `/share/${params.token}`,
				image: loaderData.post.coverImage || undefined,
				imageAlt: title,
				type: "article",
				noIndex: true,
				canonical: false,
			});
		}
		return pageHead({
			title: `${m.blog_share_page_invalid_title()} | DAM`,
			description: m.blog_share_page_invalid_desc(),
			path: `/share/${params.token}`,
			noIndex: true,
			canonical: false,
		});
	},
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: SharedPostPage,
});

function SharedPostPage() {
	const m = useM();
	const result = Route.useLoaderData();

	if (result.status !== "ok") {
		const title =
			result.status === "expired"
				? m.blog_share_page_expired_title()
				: result.status === "exhausted"
					? m.blog_share_page_exhausted_title()
					: m.blog_share_page_invalid_title();
		const description =
			result.status === "expired"
				? m.blog_share_page_expired_desc()
				: result.status === "exhausted"
					? m.blog_share_page_exhausted_desc()
					: m.blog_share_page_invalid_desc();
		return (
			<div className="page-wrap pt-14 pb-24">
				<Card className="island-shell hud-corners mx-auto max-w-xl rounded-2xl p-8 text-center md:p-10">
					<div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
						<Share2 size={26} aria-hidden="true" />
					</div>
					<h1 className="display-title mt-5 text-2xl font-bold text-(--ink)">
						{title}
					</h1>
					<p className="mx-auto mt-3 max-w-md text-sm leading-7 text-(--ink-soft)">
						{description}
					</p>
					<div className="mt-6 flex justify-center">
						<Button asChild variant="outline">
							<Link to="/blog" preload="intent">
								<ArrowLeft aria-hidden="true" />
								{m.blog_share_page_back()}
							</Link>
						</Button>
					</div>
				</Card>
			</div>
		);
	}

	return <PostDetail post={result.post} share={result.share} />;
}
