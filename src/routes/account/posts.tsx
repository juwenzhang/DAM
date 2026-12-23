import { createFileRoute } from "@tanstack/react-router";
import { AuthGate } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { listMyPostsFn } from "#/modules/blog/web/functions/account.functions";
import { type MyPostItem, MyPostsPanel } from "#/modules/blog/web/my-posts";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/account/posts")({
	head: () =>
		pageHead({
			title: m.my_posts_meta_title(),
			description: m.my_posts_sub(),
			path: "/account/posts",
			noIndex: true,
		}),
	loader: async () => listMyPostsFn(),
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: MyPostsPage,
});

function MyPostsPage() {
	const m = useM();
	const data = Route.useLoaderData();
	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.my_posts_kicker()}
				title={m.my_posts_title()}
				sub={m.my_posts_sub()}
			/>
			<div className="mt-10">
				<AuthGate>
					{data.allowed ? (
						<MyPostsPanel
							posts={data.posts as MyPostItem[]}
							canWrite={data.canWrite}
						/>
					) : null}
				</AuthGate>
			</div>
		</div>
	);
}
