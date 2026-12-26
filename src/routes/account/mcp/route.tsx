import {
	createFileRoute,
	Link,
	Outlet,
	useLocation,
} from "@tanstack/react-router";
import { KeyRound, KeySquare, ShieldCheck } from "lucide-react";
import { AuthGate } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { useM } from "#/lib/locale";

export const Route = createFileRoute("/account/mcp")({
	component: McpLayout,
});

function McpLayout() {
	const m = useM();
	const { pathname } = useLocation();
	const tabs = [
		{
			to: "/account/mcp/tokens",
			label: m.mcp_tab_tokens(),
			icon: KeyRound,
		},
		{
			to: "/account/mcp/api-keys",
			label: m.mcp_tab_api_keys(),
			icon: KeySquare,
		},
		{
			to: "/account/mcp/permissions",
			label: m.mcp_tab_permissions(),
			icon: ShieldCheck,
		},
	] as const;

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.mcp_hub_kicker()}
				title={m.mcp_hub_title()}
				sub={m.mcp_hub_sub()}
			/>
			<nav
				aria-label={m.mcp_tabs_aria()}
				className="rise-in island-shell mt-6 inline-flex max-w-full flex-wrap items-center gap-1 rounded-full p-1"
				style={{ animationDelay: "140ms" }}
			>
				{tabs.map((tab) => {
					const active =
						pathname === tab.to || pathname.startsWith(`${tab.to}/`);
					const Icon = tab.icon;
					return (
						<Link
							key={tab.to}
							to={tab.to}
							preload="intent"
							aria-current={active ? "page" : undefined}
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
			<div className="mt-8">
				<AuthGate>
					<Outlet />
				</AuthGate>
			</div>
		</div>
	);
}
