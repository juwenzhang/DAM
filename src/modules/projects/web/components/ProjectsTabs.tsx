import { Link, useLocation } from "@tanstack/react-router";
import { Bot, Github, LayoutGrid, Pencil } from "lucide-react";
import { useM } from "#/lib/locale";
import { useViewer } from "#/modules/auth/web/use-viewer";

/**
 * 作品集下的 tab 配置：后续新增工具只需在这里加一项，
 * 并在 src/routes/about/projects/ 下新增对应子路由。
 */
const PROJECT_TABS = [
	{
		to: "/about/projects/github",
		label: "GitHub",
		hintKey: "github",
		icon: Github,
	},
	{
		to: "/about/projects/material-icons",
		label: "Material Icons",
		hintKey: "material",
		icon: LayoutGrid,
	},
	{
		to: "/about/projects/mcp",
		label: "MCP Market",
		hintKey: "mcp",
		icon: Bot,
	},
] as const;

export function ProjectsTabs() {
	const m = useM();
	const { pathname } = useLocation();
	const { data: viewer } = useViewer();
	const canEdit = Boolean(viewer?.signedIn && viewer.isPrimaryOwner);

	return (
		<div className="mt-6 flex flex-wrap items-center gap-3">
			<nav
				aria-label={m.projects_tabs_aria()}
				className="rise-in island-shell inline-flex max-w-full flex-wrap items-center gap-1 rounded-full p-1"
				style={{ animationDelay: "140ms" }}
			>
				{PROJECT_TABS.map((tab) => {
					const active =
						pathname === tab.to || pathname.startsWith(`${tab.to}/`);
					const Icon = tab.icon;
					const hint =
						tab.hintKey === "github"
							? m.projects_tab_github_hint()
							: tab.hintKey === "material"
								? m.projects_tab_material_icons_hint()
								: m.projects_tab_mcp_hint();

					return (
						<Link
							key={tab.to}
							to={tab.to}
							preload="intent"
							aria-current={active ? "page" : undefined}
							title={hint}
							className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 font-mono text-xs no-underline transition-colors ${
								active
									? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
									: "border-transparent text-(--ink-soft) hover:text-(--ink)"
							}`}
						>
							<Icon size={14} aria-hidden="true" />
							{tab.label}
						</Link>
					);
				})}
			</nav>
			{canEdit && (
				<Link
					to="/settings/manage"
					search={{ tab: "projects" }}
					preload="intent"
					className="inline-flex items-center gap-1.5 rounded-full border border-(--chip-line) bg-(--chip-bg) px-4 py-2 font-mono text-xs text-(--sakura) no-underline transition-colors hover:border-(--sakura)"
				>
					<Pencil size={13} aria-hidden="true" />
					{m.projects_manage_button()}
				</Link>
			)}
		</div>
	);
}
