import { createFileRoute, redirect } from "@tanstack/react-router";

/** 工作与实习已并入关于页的「经历」页签，保留旧链接重定向 */
export const Route = createFileRoute("/internship")({
	beforeLoad: () => {
		throw redirect({ to: "/about/experience", replace: true });
	},
});
