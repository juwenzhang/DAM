import { createFileRoute, redirect } from "@tanstack/react-router";

const PROJECT_TAB_SEGMENTS = new Set(["github", "material-icons", "mcp"]);

/** 旧作品集路径统一重定向到 /about/projects 下的对应页面 */
export const Route = createFileRoute("/projects/$")({
	beforeLoad: ({ location, params }) => {
		const splat = (params._splat ?? "").replace(/^\/+|\/+$/g, "");
		const firstSegment = splat.split("/")[0] ?? "";
		const nextPath = PROJECT_TAB_SEGMENTS.has(firstSegment)
			? `/about/projects/${splat}`
			: splat
				? `/about/projects/github/${splat}`
				: "/about/projects/github";
		throw redirect({
			href: `${nextPath}${location.searchStr}${location.hash ? `#${location.hash}` : ""}`,
			replace: true,
		});
	},
});
