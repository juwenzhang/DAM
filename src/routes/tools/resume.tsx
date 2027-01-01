import { createFileRoute } from "@tanstack/react-router";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { jsonLdWebApplication, pageHead } from "#/lib/seo";
import { ResumeStudio } from "#/modules/resume/web/resume-studio";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/tools/resume")({
	head: () =>
		pageHead({
			title: m.resume_meta_title(),
			description: m.resume_meta_description(),
			path: "/tools/resume",
			jsonLd: [
				jsonLdWebApplication({
					name: m.tools_resume_label(),
					description: m.resume_meta_description(),
					path: "/tools/resume",
				}),
			],
		}),
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: ResumeStudio,
});
