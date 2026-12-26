import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/about/projects/$owner/$repo/readme-zh")({
	beforeLoad: ({ params }) => {
		throw redirect({
			to: "/about/projects/github/$owner/$repo/readme-zh",
			params: { owner: params.owner, repo: params.repo },
			replace: true,
		});
	},
});
