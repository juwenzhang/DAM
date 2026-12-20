import { createFileRoute, redirect } from "@tanstack/react-router";

/** 工作与实习已合并到 /experience，保留旧链接重定向 */
export const Route = createFileRoute("/internship")({
	beforeLoad: () => {
		throw redirect({ to: "/experience", replace: true });
	},
});
