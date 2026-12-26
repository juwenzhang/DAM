import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/about/projects/$owner/$repo/code")({
	beforeLoad: ({ params, location }) => {
		throw redirect({
			to: "/about/projects/github/$owner/$repo/code",
			params: { owner: params.owner, repo: params.repo },
			search: location.search,
			replace: true,
		});
	},
});
