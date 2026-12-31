import { Link } from "@tanstack/react-router";
import { BookOpen, CalendarRange } from "lucide-react";
import { useM } from "#/lib/locale";

const TAB_BASE =
	"inline-flex items-center gap-1.5 rounded-full border px-4 py-2 font-mono text-xs no-underline transition-colors";

export function BlogTabs({ active }: { active: "posts" | "annual" }) {
	const m = useM();
	const tabs = [
		{
			key: "posts" as const,
			to: "/blog" as const,
			label: m.blog_tab_posts(),
			icon: BookOpen,
		},
		{
			key: "annual" as const,
			to: "/blog/annual" as const,
			label: m.blog_tab_annual(),
			icon: CalendarRange,
		},
	];

	return (
		<nav
			aria-label={m.blog_tabs_aria()}
			className="island-shell mt-6 inline-flex max-w-full flex-wrap items-center gap-1 rounded-full p-1"
		>
			{tabs.map((tab) => {
				const isActive = tab.key === active;
				const Icon = tab.icon;
				return (
					<Link
						key={tab.key}
						to={tab.to}
						preload="intent"
						aria-current={isActive ? "page" : undefined}
						className={`${TAB_BASE} ${
							isActive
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
	);
}
