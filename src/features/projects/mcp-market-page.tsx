import { Link } from "@tanstack/react-router";
import {
	ArrowRight,
	Bot,
	Database,
	Github,
	ShieldCheck,
	Terminal,
	Zap,
} from "lucide-react";
import { Ornament } from "#/components/decor";
import { StatStrip } from "#/components/layout/StatStrip";
import { Badge } from "#/components/ui/badge";
import { Button } from "#/components/ui/button";
import { Card } from "#/components/ui/card";
import { useM } from "#/lib/locale";
import { SITE_URL } from "#/lib/seo";
import { DB_TYPES } from "./database-mcp-tools";
import { MCP_TOOLS } from "./mcp-tools";

const SUITE_COUNT = 2;
const GITHUB_PREVIEW_TOOLS = MCP_TOOLS.slice(0, 6).map((tool) => tool.name);

export function McpMarketPage() {
	const m = useM();

	const stats = [
		[m.mcp_market_stat_suites(), `${SUITE_COUNT}`],
		[m.mcp_market_stat_github_tools(), `${MCP_TOOLS.length}`],
		[m.mcp_market_stat_db_engines(), `${DB_TYPES.length}`],
		[m.mcp_market_stat_transport(), m.mcp_market_transport_value()],
	] as const;

	const features = [
		{
			icon: Zap,
			title: m.mcp_market_feature_protocol_title(),
			desc: m.mcp_market_feature_protocol_desc(),
		},
		{
			icon: ShieldCheck,
			title: m.mcp_market_feature_safety_title(),
			desc: m.mcp_market_feature_safety_desc(),
		},
		{
			icon: Terminal,
			title: m.mcp_market_feature_playground_title(),
			desc: m.mcp_market_feature_playground_desc(),
		},
	];

	return (
		<div className="mt-6">
			<section className="rise-in island-shell hud-corners relative overflow-hidden rounded-2xl p-6 md:p-8">
				<div
					aria-hidden="true"
					className="pointer-events-none absolute -top-24 -right-20 h-64 w-64 rounded-full bg-(--sakura)/10 blur-3xl"
				/>
				<div className="relative flex flex-wrap items-start justify-between gap-5">
					<div className="max-w-2xl">
						<p className="island-kicker">{m.mcp_market_kicker()}</p>
						<h2 className="display-title neon-text mt-3 text-2xl font-bold md:text-3xl">
							{m.mcp_market_title()}
						</h2>
						<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
							{m.mcp_market_subtitle()}
						</p>
					</div>
					<Badge
						variant="outline"
						className="inline-flex items-center gap-2 border-(--chip-line) bg-(--chip-bg) font-mono text-[0.68rem] tracking-[0.12em] text-(--sakura) uppercase"
					>
						<Bot size={13} aria-hidden="true" />
						{m.mcp_market_live_count({ count: `${SUITE_COUNT}` })}
					</Badge>
				</div>
			</section>

			<StatStrip items={stats} delay={140} className="mt-6" />

			<section
				aria-label={m.mcp_market_title()}
				className="mt-6 grid gap-5 md:grid-cols-2"
			>
				<Link
					to="/projects/mcp/github"
					preload="intent"
					className="group block h-full no-underline"
				>
					<Card className="feature-card island-shell hud-corners h-full rounded-2xl transition-transform duration-200 group-hover:-translate-y-1">
						<div className="flex h-full flex-col p-6 md:p-7">
							<div className="flex items-start justify-between gap-3">
								<div className="flex items-center gap-3">
									<span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
										<Github size={22} aria-hidden="true" />
									</span>
									<div>
										<h3 className="display-title text-xl font-bold text-(--ink) transition-colors group-hover:text-(--blush)">
											{m.mcp_market_github_title()}
										</h3>
										<p className="mt-1 font-mono text-[0.66rem] tracking-[0.12em] text-(--ink-soft) uppercase">
											{m.mcp_market_github_tagline()}
										</p>
									</div>
								</div>
								<Badge
									variant="outline"
									className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] tracking-[0.1em] text-(--sakura) uppercase"
								>
									{m.mcp_market_live_badge()}
								</Badge>
							</div>

							<p className="mt-4 flex-1 text-sm leading-7 text-(--ink-soft)">
								{m.mcp_market_github_desc()}
							</p>

							<div className="mt-5 flex flex-wrap gap-2">
								{GITHUB_PREVIEW_TOOLS.map((tool) => (
									<Badge
										key={tool}
										variant="outline"
										className="border-(--line) bg-transparent font-mono text-[0.64rem] text-(--ink-soft)"
									>
										{tool}
									</Badge>
								))}
								{MCP_TOOLS.length > GITHUB_PREVIEW_TOOLS.length && (
									<Badge
										variant="outline"
										className="border-(--line) bg-transparent font-mono text-[0.64rem] text-(--sakura)"
									>
										+{MCP_TOOLS.length - GITHUB_PREVIEW_TOOLS.length}
									</Badge>
								)}
							</div>

							<div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-(--line) pt-4 font-mono text-[0.68rem] text-(--ink-soft)">
								<span className="min-w-0 break-all">
									<span className="text-(--ink-soft)/70">
										{m.mcp_market_endpoint_label()}
									</span>{" "}
									<code className="text-(--sakura)">POST /api/github</code>
								</span>
								<span>
									{m.mcp_market_tools_count({ count: `${MCP_TOOLS.length}` })}
								</span>
							</div>

							<span className="mt-4 inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura)">
								{m.mcp_market_enter_suite()}
								<ArrowRight
									size={14}
									aria-hidden="true"
									className="transition-transform group-hover:translate-x-1"
								/>
							</span>
						</div>
					</Card>
				</Link>

				<Link
					to="/projects/mcp/database"
					preload="intent"
					className="group block h-full no-underline"
				>
					<Card className="feature-card island-shell hud-corners h-full rounded-2xl transition-transform duration-200 group-hover:-translate-y-1">
						<div className="flex h-full flex-col p-6 md:p-7">
							<div className="flex items-start justify-between gap-3">
								<div className="flex items-center gap-3">
									<span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
										<Database size={22} aria-hidden="true" />
									</span>
									<div>
										<h3 className="display-title text-xl font-bold text-(--ink) transition-colors group-hover:text-(--blush)">
											{m.mcp_market_database_title()}
										</h3>
										<p className="mt-1 font-mono text-[0.66rem] tracking-[0.12em] text-(--ink-soft) uppercase">
											{m.mcp_market_database_tagline()}
										</p>
									</div>
								</div>
								<Badge
									variant="outline"
									className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] tracking-[0.1em] text-(--sakura) uppercase"
								>
									{m.mcp_market_remote_badge()}
								</Badge>
							</div>

							<p className="mt-4 flex-1 text-sm leading-7 text-(--ink-soft)">
								{m.mcp_market_database_desc()}
							</p>

							<div className="mt-5 flex flex-wrap gap-2">
								{DB_TYPES.map((db) => (
									<Badge
										key={db.key}
										variant="outline"
										className="border-(--line) bg-transparent font-mono text-[0.64rem] text-(--ink-soft)"
									>
										{db.label}
									</Badge>
								))}
							</div>

							<div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-(--line) pt-4 font-mono text-[0.68rem] text-(--ink-soft)">
								<span className="min-w-0 break-all">
									<span className="text-(--ink-soft)/70">
										{m.mcp_market_endpoint_label()}
									</span>{" "}
									<code className="text-(--sakura)">POST /api/database</code>
								</span>
								<span>
									{m.mcp_market_db_engines_count({
										count: `${DB_TYPES.length}`,
									})}
								</span>
							</div>

							<span className="mt-4 inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura)">
								{m.mcp_market_enter_suite()}
								<ArrowRight
									size={14}
									aria-hidden="true"
									className="transition-transform group-hover:translate-x-1"
								/>
							</span>
						</div>
					</Card>
				</Link>
			</section>

			<Ornament />

			<section className="rise-in mt-8">
				<p className="island-kicker">{m.mcp_market_about_kicker()}</p>
				<h2 className="display-title mt-2 text-2xl font-bold text-(--ink)">
					{m.mcp_market_about_title()}
				</h2>
				<p className="mt-2 max-w-3xl text-sm leading-7 text-(--ink-soft)">
					{m.mcp_market_about_desc()}
				</p>

				<div className="mt-5 grid gap-4 md:grid-cols-3">
					{features.map(({ icon: Icon, title, desc }) => (
						<Card
							key={title}
							className="feature-card island-shell hud-corners rounded-2xl"
						>
							<div className="p-5">
								<span className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
									<Icon size={16} aria-hidden="true" />
								</span>
								<h3 className="display-title mt-3 text-base font-bold text-(--ink)">
									{title}
								</h3>
								<p className="mt-2 text-xs leading-6 text-(--ink-soft)">
									{desc}
								</p>
							</div>
						</Card>
					))}
				</div>

				<div className="island-shell hud-corners mt-5 rounded-2xl p-5 md:p-6">
					<div className="flex flex-wrap items-start justify-between gap-4">
						<div>
							<p className="island-kicker">{m.mcp_market_quickstart_title()}</p>
							<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
								{m.mcp_market_quickstart_desc()}
							</p>
						</div>
						<Button asChild variant="outline" size="sm">
							<Link to="/projects/mcp/github" preload="intent">
								{m.mcp_market_quickstart_more()}
								<ArrowRight aria-hidden="true" />
							</Link>
						</Button>
					</div>
					<pre className="mt-4 overflow-x-auto rounded-xl border border-(--line) bg-(--chip-bg) p-3 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
						{`claude mcp add --transport http dam-github ${SITE_URL}/api/github --header "Authorization: Bearer $GITHUB_TOKEN"`}
					</pre>
				</div>
			</section>
		</div>
	);
}
