import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BookOpen, FileText, Sparkles } from "lucide-react";
import { PageHeader } from "#/components/layout/PageHeader";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/tools/")({
	head: () =>
		pageHead({
			title: m.tools_meta_title(),
			description: m.tools_meta_description(),
			path: "/tools",
		}),
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: ToolsPage,
});

function ToolsPage() {
	const m = useM();
	const tools = [
		{
			to: "/tools/rag" as const,
			code: "01",
			label: m.tools_rag_label(),
			desc: m.tools_rag_desc(),
			badge: m.tools_rag_badge(),
			icon: BookOpen,
		},
		{
			to: "/tools/resume" as const,
			code: "02",
			label: m.tools_resume_label(),
			desc: m.tools_resume_desc(),
			badge: m.tools_resume_badge(),
			icon: FileText,
		},
	];
	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.tools_kicker()}
				title={m.tools_heading()}
				sub={m.tools_sub()}
			/>
			<div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
				{tools.map((tool) => (
					<Link
						key={tool.to}
						to={tool.to}
						preload="intent"
						className="feature-card island-shell hud-corners group relative flex items-start gap-4 overflow-hidden rounded-xl p-5 no-underline"
					>
						<span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--surface) text-(--sakura)">
							<tool.icon size={22} aria-hidden="true" />
						</span>
						<span className="min-w-0 flex-1">
							<span className="flex items-center justify-between gap-2">
								<span className="display-title flex items-baseline gap-2 text-sm font-bold text-(--ink)">
									{tool.label}
									<span className="font-mono text-[0.58rem] font-normal tracking-[0.14em] text-(--ink-soft) opacity-60">
										{tool.code}
									</span>
								</span>
								<ArrowRight
									size={14}
									aria-hidden="true"
									className="shrink-0 text-(--sakura) transition-transform group-hover:translate-x-1"
								/>
							</span>
							<span className="mt-1 block text-xs leading-6 text-(--ink-soft)">
								{tool.desc}
							</span>
							<span className="mt-2 inline-flex items-center gap-1 rounded-full border border-(--chip-line) bg-(--chip-bg) px-2 py-0.5 font-mono text-[0.6rem] text-(--sakura)">
								<Sparkles size={10} aria-hidden="true" />
								{tool.badge}
							</span>
						</span>
					</Link>
				))}
			</div>
			<p className="mt-6 font-mono text-[0.7rem] text-(--ink-soft)">
				{m.tools_upcoming_hint()}
			</p>
		</div>
	);
}
