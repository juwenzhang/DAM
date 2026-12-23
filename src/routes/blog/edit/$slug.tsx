import { createFileRoute, notFound } from "@tanstack/react-router";
import { AuthGate, OwnerOnlyNotice } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { BlogEditor } from "#/modules/blog/web/editor";
import { getEditablePostFn } from "#/modules/blog/web/functions/admin.functions";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/blog/edit/$slug")({
	loader: async ({ params }) => {
		const result = await getEditablePostFn({ data: params.slug });
		return result;
	},
	head: ({ params }) =>
		pageHead({
			title: `${m.editor_title_edit()} | DAM`,
			description: m.editor_kicker(),
			path: `/blog/edit/${params.slug}`,
			noIndex: true,
		}),
	component: EditPostPage,
});

function EditPostPage() {
	const m = useM();
	const loaderData = Route.useLoaderData();
	if (loaderData.allowed && !loaderData.post) {
		throw notFound();
	}
	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.editor_kicker()}
				title={m.editor_title_edit()}
				sub={loaderData.post?.slug ?? ""}
			/>
			<div className="mt-10">
				<AuthGate>
					{loaderData.allowed && loaderData.post ? (
						<BlogEditor
							mode="edit"
							initial={loaderData.post}
							initialCoverUrl={loaderData.coverImageUrl}
						/>
					) : (
						<OwnerOnlyNotice />
					)}
				</AuthGate>
			</div>
		</div>
	);
}
