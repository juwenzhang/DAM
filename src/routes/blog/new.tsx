import { createFileRoute } from "@tanstack/react-router";
import { AuthGate } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { BlogEditor } from "#/modules/blog/web/editor";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/blog/new")({
	head: () =>
		pageHead({
			title: `${m.editor_title_new()} | DAM`,
			description: m.editor_kicker(),
			path: "/blog/new",
			noIndex: true,
		}),
	component: NewPostPage,
});

function NewPostPage() {
	const m = useM();
	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.editor_kicker()}
				title={m.editor_title_new()}
				sub={m.editor_import_hint()}
			/>
			<div className="mt-10">
				<AuthGate>
					<BlogEditor mode="create" />
				</AuthGate>
			</div>
		</div>
	);
}
