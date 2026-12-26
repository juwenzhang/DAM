import { createFileRoute, redirect } from "@tanstack/react-router";

/** 作品集已并入关于页的「作品集」页签，保留旧链接重定向 */
export const Route = createFileRoute("/projects/")({
	beforeLoad: () => {
		throw redirect({ to: "/about/projects/github", replace: true });
	},
});
