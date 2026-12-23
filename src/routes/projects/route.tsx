import { createFileRoute, Outlet } from "@tanstack/react-router";
import { PageHeader } from "#/components/layout/PageHeader";
import { useM } from "#/lib/locale";
import { ProjectsTabs } from "#/modules/projects/web/components/ProjectsTabs";

export const Route = createFileRoute("/projects")({
	component: ProjectsLayout,
});

function ProjectsLayout() {
	const m = useM();
	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.projects_kicker()}
				title={m.projects_title()}
				sub={m.projects_sub()}
			/>
			<ProjectsTabs />
			<Outlet />
		</div>
	);
}
