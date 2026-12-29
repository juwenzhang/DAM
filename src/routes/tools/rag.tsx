import { createFileRoute } from "@tanstack/react-router";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { pageHead } from "#/lib/seo";
import { getKnowledgeWorkbenchOverviewFn } from "#/modules/knowledge/web/functions";
import { RagWorkbench } from "#/modules/knowledge/web/workbench/rag-workbench";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/tools/rag")({
	head: () =>
		pageHead({
			title: m.rag_meta_title(),
			description: m.rag_meta_description(),
			path: "/tools/rag",
			noIndex: true,
		}),
	loader: async () => {
		const overview = await getKnowledgeWorkbenchOverviewFn();
		return { overview };
	},
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: RagRoutePage,
});

function RagRoutePage() {
	const { overview } = Route.useLoaderData();
	return <RagWorkbench initialOverview={overview} />;
}
