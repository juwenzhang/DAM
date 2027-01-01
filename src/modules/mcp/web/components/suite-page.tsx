import { Link } from "@tanstack/react-router";
import {
	ArrowLeft,
	BookOpen,
	Boxes,
	CalendarRange,
	Database,
	FileUser,
	Github,
	Megaphone,
	Network,
	RadioTower,
} from "lucide-react";
import { Badge } from "#/components/ui/badge";
import { useM } from "#/lib/locale";
import { AnnouncementsMcpPanel } from "#/modules/mcp/servers/announcements/panel";
import { AnnualMcpPanel } from "#/modules/mcp/servers/annual/panel";
import { BlogMcpPanel } from "#/modules/mcp/servers/blog/panel";
import { DatabaseMcpPanel } from "#/modules/mcp/servers/database/panel";
import { GithubMcpPanel } from "#/modules/mcp/servers/github/panel";
import { MqMcpPanel } from "#/modules/mcp/servers/mq/panel";
import { RegisterConfigMcpPanel } from "#/modules/mcp/servers/register-config/panel";
import { ResumeMcpPanel } from "#/modules/mcp/servers/resume/panel";
import { VectorMcpPanel } from "#/modules/mcp/servers/vector/panel";

type SuiteKey =
	| "blog"
	| "annual"
	| "resume"
	| "announcements"
	| "github"
	| "database"
	| "mq"
	| "vector"
	| "register-config";

const SUITE_BASE =
	"inline-flex items-center gap-1.5 rounded-full border px-4 py-1.5 font-mono text-xs no-underline transition-colors";

export function McpSuitePage({ suite }: { suite: SuiteKey }) {
	const m = useM();

	const suites = [
		{
			key: "blog" as const,
			to: "/about/projects/mcp/blog" as const,
			label: m.mcp_market_blog_title(),
			tagline: m.mcp_market_blog_tagline(),
			badge: m.mcp_market_blog_badge(),
			icon: BookOpen,
		},
		{
			key: "annual" as const,
			to: "/about/projects/mcp/annual" as const,
			label: m.mcp_market_annual_title(),
			tagline: m.mcp_market_annual_tagline(),
			badge: m.mcp_market_blog_badge(),
			icon: CalendarRange,
		},
		{
			key: "resume" as const,
			to: "/about/projects/mcp/resume" as const,
			label: m.mcp_market_resume_title(),
			tagline: m.mcp_market_resume_tagline(),
			badge: m.mcp_market_blog_badge(),
			icon: FileUser,
		},
		{
			key: "announcements" as const,
			to: "/about/projects/mcp/announcements" as const,
			label: m.mcp_market_announcements_title(),
			tagline: m.mcp_market_announcements_tagline(),
			badge: m.mcp_market_blog_badge(),
			icon: Megaphone,
		},
		{
			key: "github" as const,
			to: "/about/projects/mcp/github" as const,
			label: m.mcp_market_github_title(),
			tagline: m.mcp_market_github_tagline(),
			badge: m.mcp_market_live_badge(),
			icon: Github,
		},
		{
			key: "database" as const,
			to: "/about/projects/mcp/database" as const,
			label: m.mcp_market_database_title(),
			tagline: m.mcp_market_database_tagline(),
			badge: m.mcp_market_remote_badge(),
			icon: Database,
		},
		{
			key: "mq" as const,
			to: "/about/projects/mcp/mq" as const,
			label: m.mcp_market_mq_title(),
			tagline: m.mcp_market_mq_tagline(),
			badge: m.mcp_market_remote_badge(),
			icon: RadioTower,
		},
		{
			key: "vector" as const,
			to: "/about/projects/mcp/vector" as const,
			label: m.mcp_market_vector_title(),
			tagline: m.mcp_market_vector_tagline(),
			badge: m.mcp_market_remote_badge(),
			icon: Boxes,
		},
		{
			key: "register-config" as const,
			to: "/about/projects/mcp/register-config" as const,
			label: m.mcp_market_register_config_title(),
			tagline: m.mcp_market_register_config_tagline(),
			badge: m.mcp_market_remote_badge(),
			icon: Network,
		},
	];

	const current = suites.find((item) => item.key === suite) ?? suites[0];
	const Icon = current.icon;

	return (
		<div className="mt-6">
			<Link
				to="/about/projects/mcp"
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
								{current.label}
							</h2>
							<Badge
								variant="outline"
								className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.62rem] tracking-[0.1em] text-(--sakura) uppercase"
							>
								{current.badge}
							</Badge>
						</div>
						<p className="mt-1 font-mono text-[0.68rem] tracking-[0.12em] text-(--ink-soft) uppercase">
							{current.tagline}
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
				{suite === "blog" && <BlogMcpPanel />}
				{suite === "annual" && <AnnualMcpPanel />}
				{suite === "resume" && <ResumeMcpPanel />}
				{suite === "announcements" && <AnnouncementsMcpPanel />}
				{suite === "github" && <GithubMcpPanel />}
				{suite === "database" && <DatabaseMcpPanel />}
				{suite === "mq" && <MqMcpPanel />}
				{suite === "vector" && <VectorMcpPanel />}
				{suite === "register-config" && <RegisterConfigMcpPanel />}
			</div>
		</div>
	);
}
