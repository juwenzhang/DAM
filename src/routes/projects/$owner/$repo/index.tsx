import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/projects/$owner/$repo/")({
	beforeLoad: ({ params }) => {
		throw redirect({
			to: "/projects/github/$owner/$repo",
			params: { owner: params.owner, repo: params.repo },
			replace: true,
		});
	},
});
