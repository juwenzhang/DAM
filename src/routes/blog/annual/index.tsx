import { normalizeAnnualYear } from "@dam/contracts/annual/report";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { BlogListSkeleton } from "#/components/layout/RouteStates";
import { jsonLdBreadcrumb, pageHead } from "#/lib/seo";
import { AnnualHub } from "#/modules/annual/web/components";
import { listAnnualReportsFn } from "#/modules/annual/web/functions/read.functions";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/blog/annual/")({
	validateSearch: (search: Record<string, unknown>): { year?: number } => {
		const year = normalizeAnnualYear(search.year);
		return year ? { year } : {};
	},
	loader: async () => listAnnualReportsFn(),
	head: () =>
		pageHead({
			title: m.annual_meta_title(),
			description: m.annual_meta_description(),
			path: "/blog/annual",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_blog(), path: "/blog" },
					{ name: m.blog_tab_annual(), path: "/blog/annual" },
				]),
			],
		}),
	pendingComponent: BlogListSkeleton,
	component: AnnualPage,
});

function AnnualPage() {
	const reports = Route.useLoaderData();
	const search = Route.useSearch();
	const navigate = useNavigate();

	const handleSelectYear = (year: number) => {
		void navigate({
			to: "/blog/annual",
			search: { year },
			replace: true,
		});
	};

	return (
		<AnnualHub
			reports={reports}
			selectedYear={search.year}
			onSelectYear={handleSelectYear}
		/>
	);
}
