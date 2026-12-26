import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/about/projects/")({
	beforeLoad: () => {
		throw redirect({ to: "/about/projects/github", replace: true });
	},
});
