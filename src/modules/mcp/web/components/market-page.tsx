import {
	ANNOUNCEMENT_MCP_TOOLS,
	ANNUAL_MCP_TOOLS,
	BLOG_MCP_TOOLS,
	RESUME_MCP_TOOLS,
} from "@dam/contracts/mcp/permissions";
import { Link } from "@tanstack/react-router";
import {
	ArrowRight,
	BookOpen,
	Bot,
	Boxes,
	CalendarRange,
	Database,
	FileUser,
	Github,
	Megaphone,
	Network,
	RadioTower,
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
import { DB_TOOLS, DB_TYPES } from "#/modules/mcp/servers/database/tools";
import { MCP_TOOLS } from "#/modules/mcp/servers/github/tools";
import { MQ_ENGINES, MQ_TOOLS } from "#/modules/mcp/servers/mq/tools";
import {
	REGISTER_CONFIG_ENGINES,
	REGISTER_CONFIG_TOOLS,
} from "#/modules/mcp/servers/register-config/tools";
import {
	VECTOR_ENGINES,
	VECTOR_TOOLS,
} from "#/modules/mcp/servers/vector/tools";

const SUITE_COUNT = 9;
const BLOG_TOOL_COUNT = BLOG_MCP_TOOLS.length;
const ANNUAL_TOOL_COUNT = ANNUAL_MCP_TOOLS.length;
const RESUME_TOOL_COUNT = RESUME_MCP_TOOLS.length;
const ANNOUNCEMENT_TOOL_COUNT = ANNOUNCEMENT_MCP_TOOLS.length;
const TOTAL_ENGINES =
	DB_TYPES.length +
	MQ_ENGINES.length +
	VECTOR_ENGINES.length +
	REGISTER_CONFIG_ENGINES.length;
const GITHUB_PREVIEW_TOOLS = MCP_TOOLS.slice(0, 6).map((tool) => tool.name);

function countTools(toolsByEngine: Record<string, unknown[]>): number {
	return Object.values(toolsByEngine).reduce(
		(total, items) => total + items.length,
		0,
	);
}

const DB_TOOL_COUNT = countTools(DB_TOOLS);
const MQ_TOOL_COUNT = countTools(MQ_TOOLS);
const VECTOR_TOOL_COUNT = countTools(VECTOR_TOOLS);
const REGISTER_CONFIG_TOOL_COUNT = countTools(REGISTER_CONFIG_TOOLS);

function suiteSummary(
	m: ReturnType<typeof useM>,
	tools: number,
	engines: number,
): string {
	return m.mcp_market_suite_summary({
		tools: `${tools}`,
		engines: `${engines}`,
	});
}

export function McpMarketPage() {
	const m = useM();

	const suites = [
		{
			key: "blog",
			to: "/about/projects/mcp/blog" as const,
			Icon: BookOpen,
			title: m.mcp_market_blog_title(),
			tagline: m.mcp_market_blog_tagline(),
			desc: m.mcp_market_blog_desc(),
			badge: m.mcp_market_blog_badge(),
			endpoint: "/api/blog",
			tags: BLOG_MCP_TOOLS.slice(0, 6).map((tool) => tool.name),
			extraCount: BLOG_TOOL_COUNT - 6,
			footer: m.mcp_market_tools_count({ count: `${BLOG_TOOL_COUNT}` }),
		},
		{
			key: "annual",
			to: "/about/projects/mcp/annual" as const,
			Icon: CalendarRange,
			title: m.mcp_market_annual_title(),
			tagline: m.mcp_market_annual_tagline(),
			desc: m.mcp_market_annual_desc(),
			badge: m.mcp_market_blog_badge(),
			endpoint: "/api/annual",
			tags: ANNUAL_MCP_TOOLS.slice(0, 6).map((tool) => tool.name),
			extraCount: ANNUAL_TOOL_COUNT - 6,
			footer: m.mcp_market_tools_count({ count: `${ANNUAL_TOOL_COUNT}` }),
		},
		{
			key: "resume",
			to: "/about/projects/mcp/resume" as const,
			Icon: FileUser,
			title: m.mcp_market_resume_title(),
			tagline: m.mcp_market_resume_tagline(),
			desc: m.mcp_market_resume_desc(),
			badge: m.mcp_market_blog_badge(),
			endpoint: "/api/resume",
			tags: RESUME_MCP_TOOLS.slice(0, 6).map((tool) => tool.name),
			extraCount: RESUME_TOOL_COUNT - 6,
			footer: m.mcp_market_tools_count({ count: `${RESUME_TOOL_COUNT}` }),
		},
		{
			key: "announcements",
			to: "/about/projects/mcp/announcements" as const,
			Icon: Megaphone,
			title: m.mcp_market_announcements_title(),
			tagline: m.mcp_market_announcements_tagline(),
			desc: m.mcp_market_announcements_desc(),
			badge: m.mcp_market_blog_badge(),
			endpoint: "/api/announcements",
			tags: ANNOUNCEMENT_MCP_TOOLS.slice(0, 6).map((tool) => tool.name),
			extraCount: ANNOUNCEMENT_TOOL_COUNT - 6,
			footer: m.mcp_market_tools_count({
				count: `${ANNOUNCEMENT_TOOL_COUNT}`,
			}),
		},
		{
			key: "github",
			to: "/about/projects/mcp/github" as const,
			Icon: Github,
			title: m.mcp_market_github_title(),
			tagline: m.mcp_market_github_tagline(),
			desc: m.mcp_market_github_desc(),
			badge: m.mcp_market_live_badge(),
			endpoint: "/api/github",
			tags: GITHUB_PREVIEW_TOOLS,
			extraCount: MCP_TOOLS.length - GITHUB_PREVIEW_TOOLS.length,
			footer: m.mcp_market_tools_count({ count: `${MCP_TOOLS.length}` }),
		},
		{
			key: "database",
			to: "/about/projects/mcp/database" as const,
			Icon: Database,
			title: m.mcp_market_database_title(),
			tagline: m.mcp_market_database_tagline(),
			desc: m.mcp_market_database_desc(),
			badge: m.mcp_market_remote_badge(),
			endpoint: "/api/database",
			tags: DB_TYPES.map((db) => db.label),
			extraCount: 0,
			footer: suiteSummary(m, DB_TOOL_COUNT, DB_TYPES.length),
		},
		{
			key: "mq",
			to: "/about/projects/mcp/mq" as const,
			Icon: RadioTower,
			title: m.mcp_market_mq_title(),
			tagline: m.mcp_market_mq_tagline(),
			desc: m.mcp_market_mq_desc(),
			badge: m.mcp_market_remote_badge(),
			endpoint: "/api/mq",
			tags: MQ_ENGINES.map((engine) => engine.label),
			extraCount: 0,
			footer: suiteSummary(m, MQ_TOOL_COUNT, MQ_ENGINES.length),
		},
		{
			key: "vector",
			to: "/about/projects/mcp/vector" as const,
			Icon: Boxes,
			title: m.mcp_market_vector_title(),
			tagline: m.mcp_market_vector_tagline(),
			desc: m.mcp_market_vector_desc(),
			badge: m.mcp_market_remote_badge(),
			endpoint: "/api/vector",
			tags: VECTOR_ENGINES.map((engine) => engine.label),
			extraCount: 0,
			footer: suiteSummary(m, VECTOR_TOOL_COUNT, VECTOR_ENGINES.length),
		},
		{
			key: "register-config",
			to: "/about/projects/mcp/register-config" as const,
			Icon: Network,
			title: m.mcp_market_register_config_title(),
			tagline: m.mcp_market_register_config_tagline(),
			desc: m.mcp_market_register_config_desc(),
			badge: m.mcp_market_remote_badge(),
			endpoint: "/api/register-config",
			tags: REGISTER_CONFIG_ENGINES.map((engine) => engine.label),
			extraCount: 0,
			footer: suiteSummary(
				m,
				REGISTER_CONFIG_TOOL_COUNT,
				REGISTER_CONFIG_ENGINES.length,
			),
		},
	];

	const stats = [
		{
			label: m.mcp_market_stat_suites(),
			value: `${SUITE_COUNT}`,
			icon: "folder-store",
		},
		{
			label: m.mcp_market_stat_github_tools(),
			value: `${MCP_TOOLS.length}`,
			icon: "folder-github",
		},
		{
			label: m.mcp_market_stat_db_engines(),
			value: `${TOTAL_ENGINES}`,
			icon: "folder-database",
		},
		{
			label: m.mcp_market_stat_transport(),
			value: m.mcp_market_transport_value(),
			icon: "folder-connection",
		},
	];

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
				className="mt-6 grid gap-5 md:grid-cols-2 xl:grid-cols-3"
			>
				{suites.map((suite) => {
					const Icon = suite.Icon;
					return (
						<Link
							key={suite.key}
							to={suite.to}
							preload="intent"
							className="group block h-full no-underline"
						>
							<Card className="feature-card island-shell hud-corners h-full rounded-2xl transition-transform duration-200 group-hover:-translate-y-1">
								<div className="flex h-full flex-col p-6 md:p-7">
									<div className="flex items-start justify-between gap-3">
										<div className="flex items-center gap-3">
											<span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
												<Icon size={22} aria-hidden="true" />
											</span>
											<div>
												<h3 className="display-title text-xl font-bold text-(--ink) transition-colors group-hover:text-(--blush)">
													{suite.title}
												</h3>
												<p className="mt-1 font-mono text-[0.66rem] tracking-[0.12em] text-(--ink-soft) uppercase">
													{suite.tagline}
												</p>
											</div>
										</div>
										<Badge
											variant="outline"
											className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] tracking-[0.1em] text-(--sakura) uppercase"
										>
											{suite.badge}
										</Badge>
									</div>

									<p className="mt-4 flex-1 text-sm leading-7 text-(--ink-soft)">
										{suite.desc}
									</p>

									<div className="mt-5 flex flex-wrap gap-2">
										{suite.tags.map((tag) => (
											<Badge
												key={tag}
												variant="outline"
												className="border-(--line) bg-transparent font-mono text-[0.64rem] text-(--ink-soft)"
											>
												{tag}
											</Badge>
										))}
										{suite.extraCount > 0 && (
											<Badge
												variant="outline"
												className="border-(--line) bg-transparent font-mono text-[0.64rem] text-(--sakura)"
											>
												+{suite.extraCount}
											</Badge>
										)}
									</div>

									<div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-(--line) pt-4 font-mono text-[0.68rem] text-(--ink-soft)">
										<span className="min-w-0 break-all">
											<span className="text-(--ink-soft)/70">
												{m.mcp_market_endpoint_label()}
											</span>{" "}
											<code className="text-(--sakura)">
												POST {suite.endpoint}
											</code>
										</span>
										<span>{suite.footer}</span>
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
					);
				})}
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
							<Link to="/about/projects/mcp/github" preload="intent">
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
