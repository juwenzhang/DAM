import { createFileRoute } from "@tanstack/react-router";
import { MaterialIconsPage } from "#/features/projects/material-icons-page";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/projects/material-icons")({
	head: () =>
		pageHead({
			title: "Material Icons 图标库 | 作品集 | DAM",
			description:
				"浏览 Material Icon Theme 文件与文件夹图标，支持搜索、筛选并复制可直接用于其他项目的 SVG 在线链接。",
			path: "/projects/material-icons",
			jsonLd: [
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "作品集", path: "/projects" },
					{ name: "Material Icons", path: "/projects/material-icons" },
				]),
				jsonLdCollectionPage({
					name: "Material Icons 图标库",
					description:
						"Material Icon Theme 文件与文件夹 SVG 图标集合，提供可被其他项目直接引用的在线链接。",
					path: "/projects/material-icons",
				}),
			],
		}),
	component: MaterialIconsPage,
});
