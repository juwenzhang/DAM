import { createFileRoute, Outlet } from "@tanstack/react-router";
import { ProjectsTabs } from "#/modules/projects/web/components/ProjectsTabs";

export const Route = createFileRoute("/about/projects")({
	component: ProjectsLayout,
});

function ProjectsLayout() {
	return (
		<>
			<ProjectsTabs />
			<Outlet />
		</>
	);
}
