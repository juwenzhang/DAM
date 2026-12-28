import { imagekitUrl } from "@dam/domain/media/imagekit-paths";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Github, MoveRight } from "lucide-react";
import {
	Ambient,
	CatEars,
	Ornament,
	Petals,
	TechMarquee,
} from "#/components/decor";
import { HomeSkeleton } from "#/components/layout/RouteStates";
import { MaterialIcon } from "#/components/material-icon";
import { Button } from "#/components/ui/button";
import { type Messages, useLocale, useM } from "#/lib/locale";
import { jsonLdPerson, jsonLdWebsite, pageHead } from "#/lib/seo";
import { PostCard } from "#/modules/blog/web/components";
import { getPosts } from "#/modules/blog/web/functions/read.functions";
import {
	ContributionsHeatmap,
	GithubStatsStrip,
} from "#/modules/github/web/components";
import { useSiteContent } from "#/modules/site/web/profile-context";
import { profileFromMatches } from "#/modules/site/web/root-data";
import { m } from "#/paraglide/messages";
import { getLocale } from "#/paraglide/runtime";

function getModules(m: Messages) {
	return [
		{
			href: "/blog",
			label: m.home_module_blog_label(),
			desc: m.home_module_blog_desc(),
			icon: "folder-content",
			code: "01",
		},
		{
			href: "/about/projects",
			label: m.home_module_projects_label(),
			desc: m.home_module_projects_desc(),
			icon: "folder-project",
			code: "02",
		},
		{
			href: "/about/experience",
			label: m.home_module_experience_label(),
			desc: m.home_module_experience_desc(),
			icon: "folder-event",
			code: "03",
		},
		{
			href: "/about/photos",
			label: m.home_module_photos_label(),
			desc: m.home_module_photos_desc(),
			icon: "folder-images",
			code: "04",
		},
		{
			href: "/about",
			label: m.home_module_about_label(),
			desc: m.home_module_about_desc(),
			icon: "folder-home",
			code: "05",
		},
		{
			href: "/api-docs",
			label: m.home_module_api_label(),
			desc: m.home_module_api_desc(),
			icon: "folder-api",
			code: "06",
		},
	];
}

export const Route = createFileRoute("/")({
	head: ({ matches }) => {
		const profile = profileFromMatches(matches);
		const locale = getLocale();
		const focus =
			locale === "en" ? profile.focusEn || profile.focus : profile.focus;
		return pageHead({
			title: m.site_title({ name: profile.name }),
			description: m.site_description({
				name: profile.name,
				handle: profile.handle,
				focus,
			}),
			path: "/",
			jsonLd: [jsonLdWebsite(profile), jsonLdPerson(profile)],
		});
	},
	loader: () => getPosts(),
	pendingComponent: HomeSkeleton,
	component: Home,
});

function Home() {
	const posts = Route.useLoaderData();
	const latest = posts[0];
	const locale = useLocale();
	const m = useM();
	const { profile } = useSiteContent();
	const focus = locale === "en" ? profile.focusEn : profile.focus;
	const modules = getModules(m);

	return (
		<div className="page-wrap pt-14 pb-20 md:pt-20">
			{/* Hero：自我介绍 + 头像 HUD 环 + 花瓣/光晕装饰 */}
			<section className="rise-in relative grid items-center gap-12 md:grid-cols-[1fr_auto]">
				<Ambient />
				<Petals />
				<div>
					<div className="flex items-center gap-4">
						<p className="island-kicker">{m.hero_kicker()}</p>
						<span className="inline-flex items-center gap-2 font-mono text-[0.72rem] tracking-[0.18em] text-(--ember)">
							<span className="status-dot" />
							{m.hero_status()}
						</span>
					</div>
					<h1 className="display-title neon-text mt-5 text-4xl leading-tight font-bold tracking-tight md:text-6xl">
						{m.hero_title({ name: profile.name })}
					</h1>
					<p className="mt-5 max-w-xl text-base leading-8 text-(--ink-soft) md:text-lg">
						{m.hero_description({ focus })}
					</p>
					<div className="mt-8 flex flex-col gap-3 sm:flex-row">
						<Button asChild size="lg">
							<Link to="/blog">
								{m.hero_primary_cta()}
								<ArrowRight aria-hidden="true" />
							</Link>
						</Button>
						<Button
							asChild
							variant="outline"
							size="lg"
							className="border-(--line-strong) bg-transparent text-(--ink) hover:bg-(--chip-bg) hover:text-(--blush)"
						>
							<a
								href={profile.github}
								target="_blank"
								rel="noopener noreferrer"
							>
								<Github aria-hidden="true" />
								{m.hero_secondary_cta()}
							</a>
						</Button>
					</div>
				</div>

				<div className="relative w-full max-w-md justify-self-center md:w-[21rem] md:justify-self-end lg:w-[24rem] xl:w-[27rem]">
					<div className="relative pb-7">
						<figure className="feature-card island-shell hud-corners group relative rounded-2xl p-2">
							<div className="relative overflow-hidden rounded-xl bg-(--void-deep)">
								<img
									src={imagekitUrl("dam-site/bg/bg1.webp")}
									alt={m.hero_door_alt()}
									width={825}
									height={606}
									fetchPriority="high"
									decoding="async"
									className="aspect-[825/606] w-full object-cover saturate-[0.9] transition-transform duration-500 group-hover:scale-[1.02]"
								/>
								<div
									className="pointer-events-none absolute inset-0"
									style={{
										background:
											"linear-gradient(to top, color-mix(in oklab, var(--void) 72%, transparent), transparent 58%)",
									}}
								/>
								<div
									className="pointer-events-none absolute inset-0"
									style={{
										background:
											"linear-gradient(to right, color-mix(in oklab, var(--void) 24%, transparent), transparent 42%)",
									}}
								/>
								<div className="pointer-events-none absolute inset-0 ring-1 ring-(--sakura)/20 ring-inset" />
								<figcaption className="absolute inset-x-3 bottom-3 flex items-center justify-between gap-2 font-sans text-[0.62rem] tracking-[0.18em] text-(--blush)">
									<span>{m.hero_door_caption()}</span>
									<span className="font-mono text-[0.58rem] text-(--ink-soft)">
										{m.hero_door_label()}
									</span>
								</figcaption>
							</div>
						</figure>

						<figure className="group absolute bottom-0 -left-2 z-10 w-[42%] rotate-[-3deg] transition-transform duration-300 hover:z-20 hover:-translate-y-1 hover:rotate-0 sm:-left-4">
							<span
								aria-hidden="true"
								className="absolute -top-2 left-1/2 z-20 h-4 w-14 -translate-x-1/2 -rotate-2 rounded-[2px] shadow-[0_1px_4px_rgba(0,0,0,0.12)] backdrop-blur-sm"
								style={{
									background:
										"color-mix(in oklab, var(--sakura) 48%, transparent)",
								}}
							/>
							<div className="island-shell hud-corners rounded-xl p-1.5 shadow-[0_14px_28px_rgba(42,26,28,0.28)]">
								<div className="relative overflow-hidden rounded-lg bg-(--void-deep)">
									<img
										src={imagekitUrl("dam-site/bg/bg2.webp")}
										alt={m.hero_steps_alt()}
										width={1023}
										height={1464}
										loading="lazy"
										decoding="async"
										className="aspect-[1023/1464] w-full object-cover saturate-[0.92] transition-transform duration-500 group-hover:scale-[1.03]"
									/>
									<div
										className="pointer-events-none absolute inset-0"
										style={{
											background:
												"linear-gradient(to top, color-mix(in oklab, var(--void) 68%, transparent), transparent 46%)",
										}}
									/>
									<div className="pointer-events-none absolute inset-0 ring-1 ring-(--sakura)/20 ring-inset" />
									<figcaption className="absolute inset-x-2 bottom-2 flex items-center justify-between gap-1 font-sans text-[0.54rem] tracking-[0.14em] text-(--blush)">
										<span>{m.hero_steps_caption()}</span>
										<span className="font-mono text-[0.48rem] text-(--ink-soft)">
											{m.hero_steps_label()}
										</span>
									</figcaption>
								</div>
							</div>
						</figure>
					</div>

					<div className="mt-3 flex items-center justify-center gap-3 md:justify-end">
						<div className="relative shrink-0">
							<CatEars className="absolute -top-6 left-1/2 z-0 w-20 -translate-x-1/2" />
							<div className="avatar-ring relative z-10 h-11 w-11">
								<img
									src={imagekitUrl("dam-site/avatar.webp")}
									alt={m.hero_avatar_alt({ name: profile.name })}
									width={400}
									height={400}
									decoding="async"
									className="h-full w-full object-cover"
								/>
							</div>
						</div>
						<p className="font-mono text-[0.68rem] tracking-[0.12em] text-(--ink-soft)">
							{profile.handle}
							<span className="mx-1.5 text-(--sakura-deep)">/</span>
							{m.hero_avatar_note()}
						</p>
					</div>
				</div>
			</section>

			{/* 技术栈 logo 跑马灯 + GitHub 实时统计 */}
			<div className="rise-in mt-12" style={{ animationDelay: "120ms" }}>
				<TechMarquee />
			</div>
			<GithubStatsStrip />

			{/* 枢纽入口 */}
			<section className="rise-in mt-16" style={{ animationDelay: "200ms" }}>
				<div className="flex items-end justify-between gap-4">
					<h2 className="display-title text-2xl font-bold text-(--ink)">
						{m.home_modules_title()}
					</h2>
					<hr className="neon-line mb-3 hidden flex-1 md:block" />
				</div>
				<div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
					{modules.map(({ href, label, desc, icon, code }) => (
						<Link
							key={href}
							to={href}
							preload="intent"
							className="feature-card island-shell hud-corners group relative flex items-start gap-4 overflow-hidden rounded-xl p-5 no-underline"
						>
							<span
								aria-hidden="true"
								className="pointer-events-none absolute -top-8 -right-8 h-24 w-24 rounded-full bg-(--sakura) opacity-[0.06] blur-2xl transition-opacity duration-200 group-hover:opacity-[0.14]"
							/>
							<span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--surface) p-2 transition-transform duration-200 group-hover:scale-110">
								<MaterialIcon name={icon} size={26} />
							</span>
							<span className="min-w-0 flex-1">
								<span className="flex items-center justify-between gap-2">
									<span className="display-title flex items-baseline gap-2 text-sm font-bold text-(--ink)">
										{label}
										<span className="font-mono text-[0.58rem] font-normal tracking-[0.14em] text-(--ink-soft) opacity-60">
											{code}
										</span>
									</span>
									<MoveRight
										size={14}
										aria-hidden="true"
										className="shrink-0 text-(--sakura) transition-transform group-hover:translate-x-1"
									/>
								</span>
								<span className="mt-1 block text-xs leading-6 text-(--ink-soft)">
									{desc}
								</span>
							</span>
						</Link>
					))}
				</div>
			</section>

			<ContributionsHeatmap />

			<Ornament />

			{/* 最新日志 */}
			{latest && (
				<section className="rise-in mt-16" style={{ animationDelay: "280ms" }}>
					<div className="flex items-end justify-between gap-4">
						<h2 className="display-title text-2xl font-bold text-(--ink)">
							{m.home_latest_title()}
						</h2>
						<Link
							to="/blog"
							preload="intent"
							className="inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline"
						>
							{m.home_latest_all()}
							<MoveRight size={14} aria-hidden="true" />
						</Link>
					</div>
					<div className="mt-6">
						<PostCard post={latest} />
					</div>
				</section>
			)}
		</div>
	);
}
