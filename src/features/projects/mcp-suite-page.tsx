import { Link } from "@tanstack/react-router";
import { ArrowLeft, Database, Github } from "lucide-react";
import { Badge } from "#/components/ui/badge";
import { useM } from "#/lib/locale";
import { DatabaseMcpPanel } from "./database-mcp-panel";
import { GithubMcpPanel } from "./github-mcp-panel";

type SuiteKey = "github" | "database";

const SUITE_BASE =
	"inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 font-mono text-xs no-underline transition-colors";

export function McpSuitePage({ suite }: { suite: SuiteKey }) {
	const m = useM();
	const isGithub = suite === "github";
	const Icon = isGithub ? Github : Database;
	const title = isGithub
		? m.mcp_market_github_title()
		: m.mcp_market_database_title();
	const tagline = isGithub
		? m.mcp_market_github_tagline()
		: m.mcp_market_database_tagline();
	const badge = isGithub
		? m.mcp_market_live_badge()
		: m.mcp_market_remote_badge();

	const suites = [
		{
			key: "github" as const,
			to: "/projects/mcp/github" as const,
			label: m.mcp_market_github_title(),
			icon: Github,
		},
		{
			key: "database" as const,
			to: "/projects/mcp/database" as const,
			label: m.mcp_market_database_title(),
			icon: Database,
		},
	];

	return (
		<div className="mt-6">
			<Link
				to="/projects/mcp"
				preload="intent"
				className="inline-flex items-center gap-1.5 font-mono text-xs text-(--ink-soft) no-underline transition-colors hover:text-(--sakura)"
			>
				<ArrowLeft size={13} aria-hidden="true" />
				{m.mcp_suite_back()}
			</Link>

			<div className="mt-5 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
				<div className="flex items-start gap-4">
					<span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
						<Icon size={22} aria-hidden="true" />
					</span>
					<div>
						<div className="flex flex-wrap items-center gap-2">
							<h2 className="display-title text-2xl font-bold text-(--ink)">
								{title}
							</h2>
							<Badge
								variant="outline"
								className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] tracking-[0.1em] text-(--sakura) uppercase"
							>
								{badge}
							</Badge>
						</div>
						<p className="mt-1 font-mono text-[0.68rem] tracking-[0.12em] text-(--ink-soft) uppercase">
							{tagline}
						</p>
					</div>
				</div>

				<nav
					aria-label={m.mcp_suite_nav_aria()}
					className="island-shell inline-flex max-w-full flex-wrap items-center gap-1 self-start rounded-full p-1 lg:self-auto"
				>
					{suites.map((item) => {
						const active = item.key === suite;
						const ItemIcon = item.icon;
						return (
							<Link
								key={item.key}
								to={item.to}
								preload="intent"
								aria-current={active ? "page" : undefined}
								className={`${SUITE_BASE} ${
									active
										? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
										: "border-transparent text-(--ink-soft) hover:text-(--ink)"
								}`}
							>
								<ItemIcon size={14} aria-hidden="true" />
								{item.label}
							</Link>
						);
					})}
				</nav>
			</div>

			<div className="island-shell hud-corners mt-6 rounded-2xl p-5 md:p-8">
				{isGithub ? <GithubMcpPanel /> : <DatabaseMcpPanel />}
			</div>
		</div>
	);
}
