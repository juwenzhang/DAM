import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/account/mcp/")({
	beforeLoad: () => {
		throw redirect({ to: "/account/mcp/tokens", replace: true });
	},
});
