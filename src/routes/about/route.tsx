import {
	createFileRoute,
	Link,
	Outlet,
	useLocation,
} from "@tanstack/react-router";
import { Briefcase, Camera, FolderGit2, Sparkles } from "lucide-react";
import { PageHeader } from "#/components/layout/PageHeader";
import { PageSkeleton } from "#/components/layout/RouteStates";
import { useLocale, useM } from "#/lib/locale";
import { getPosts } from "#/modules/blog/web/functions/read.functions";
import {
	useSiteAbout,
	useSiteContent,
} from "#/modules/site/web/profile-context";
import { ShareResumeButton } from "#/modules/site/web/share-resume";

export const Route = createFileRoute("/about")({
	loader: async () => {
		const posts = await getPosts();
		return { posts };
	},
	pendingComponent: PageSkeleton,
	component: AboutLayout,
});

function AboutLayout() {
	const m = useM();
	const locale = useLocale();
	const { pathname } = useLocation();
	const { posts } = Route.useLoaderData();
	const { profile } = useSiteContent();
	const about = useSiteAbout();
	const sub =
		locale === "en"
			? about.sub.en || about.sub.zh
			: about.sub.zh || about.sub.en;

	const tabs = [
		{
			to: "/about",
			label: m.nav_about(),
			icon: Sparkles,
			active: pathname === "/about" || pathname === "/about/",
		},
		{
			to: "/about/experience",
			label: m.nav_experience(),
			icon: Briefcase,
			active:
				pathname === "/about/experience" ||
				pathname.startsWith("/about/experience/"),
		},
		{
			to: "/about/projects",
			label: m.nav_projects(),
			icon: FolderGit2,
			active:
				pathname === "/about/projects" ||
				pathname.startsWith("/about/projects/"),
		},
		{
			to: "/about/photos",
			label: m.photos_tab(),
			icon: Camera,
			active:
				pathname === "/about/photos" || pathname.startsWith("/about/photos/"),
		},
	] as const;

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.about_kicker()}
				title={profile.name}
				sub={sub || m.about_sub()}
				action={<ShareResumeButton postCount={posts.length} />}
			/>
			<nav
				aria-label={m.about_tabs_aria()}
				className="rise-in island-shell mt-6 inline-flex max-w-full flex-wrap items-center gap-1 rounded-full p-1"
				style={{ animationDelay: "140ms" }}
			>
				{tabs.map((tab) => {
					const Icon = tab.icon;
					return (
						<Link
							key={tab.to}
							to={tab.to}
							preload="intent"
							aria-current={tab.active ? "page" : undefined}
							className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 font-mono text-xs no-underline transition-colors ${
								tab.active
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
			<Outlet />
		</div>
	);
}
