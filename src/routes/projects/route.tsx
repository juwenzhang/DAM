import { createFileRoute, Outlet } from "@tanstack/react-router";
import { PageHeader } from "#/components/layout/PageHeader";
import { ProjectsTabs } from "#/features/projects/ProjectsTabs";

export const Route = createFileRoute("/projects")({
	component: ProjectsLayout,
});

function ProjectsLayout() {
	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker="Projects"
				title="作品集"
				sub="PROJECTS // GITHUB & ONLINE TOOLS"
			/>
			<ProjectsTabs />
			<Outlet />
		</div>
	);
}
