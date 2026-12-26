import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/about/projects/$owner/$repo/readme")({
	beforeLoad: ({ params }) => {
		throw redirect({
			to: "/about/projects/github/$owner/$repo/readme",
			params: { owner: params.owner, repo: params.repo },
			replace: true,
		});
	},
});
