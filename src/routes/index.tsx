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
import { SITE_COPY } from "#/data/site-copy";
import { PostCard } from "#/features/blog/components";
import { getPosts } from "#/features/blog/server";
import {
	ContributionsHeatmap,
	GithubStatsStrip,
} from "#/features/github/components";
import {
	jsonLdPerson,
	jsonLdWebsite,
	pageHead,
	SITE_DESCRIPTION,
} from "#/lib/seo";

const modules = [
	{
		href: "/blog",
		label: "博客",
		desc: "技术笔记与实验日志",
		icon: "folder-content",
		code: "01",
	},
	{
		href: "/projects",
		label: "作品集",
		desc: "从实验室到枢纽，做过的东西",
		icon: "folder-project",
		code: "02",
	},
	{
		href: "/work",
		label: "工作经历",
		desc: "全职 / 兼职 / 合同记录",
		icon: "folder-client",
		code: "03",
	},
	{
		href: "/internship",
		label: "实习经历",
		desc: "实习旅程的起点",
		icon: "folder-class",
		code: "04",
	},
	{
		href: "/experience",
		label: "经历时间线",
		desc: "聚合所有经历，按类型筛选",
		icon: "folder-event",
		code: "05",
	},
	{
		href: "/about",
		label: "关于",
		desc: "学校 / 邮箱 / 掘金 / 技术栈",
		icon: "folder-home",
		code: "06",
	},
];

export const Route = createFileRoute("/")({
	head: () =>
		pageHead({
			title: "DAM — luhanxin 的个人开发枢纽",
			description: SITE_DESCRIPTION,
			path: "/",
			jsonLd: [jsonLdWebsite(), jsonLdPerson()],
		}),
	loader: () => getPosts(),
	pendingComponent: HomeSkeleton,
	component: Home,
});

function Home() {
	const posts = Route.useLoaderData();
	const latest = posts[0];
	const { hero } = SITE_COPY;

	return (
		<div className="page-wrap pt-14 pb-20 md:pt-20">
			{/* Hero：自我介绍 + 头像 HUD 环 + 花瓣/光晕装饰 */}
			<section className="rise-in relative grid items-center gap-12 md:grid-cols-[1fr_auto]">
				<Ambient />
				<Petals />
				<div>
					<div className="flex items-center gap-4">
						<p className="island-kicker">{hero.kicker}</p>
						<span className="inline-flex items-center gap-2 font-mono text-[0.72rem] tracking-[0.18em] text-(--ember)">
							<span className="status-dot" />
							{hero.status}
						</span>
					</div>
					<h1 className="display-title neon-text mt-5 text-4xl leading-tight font-bold tracking-tight md:text-6xl">
						{hero.title}
					</h1>
					<p className="mt-5 max-w-xl text-base leading-8 text-(--ink-soft) md:text-lg">
						{hero.description}
					</p>
					<div className="mt-8 flex flex-col gap-3 sm:flex-row">
						<Button asChild size="lg">
							<Link to="/blog">
								{hero.primaryCta}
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
								href="https://github.com/juwenzhang"
								target="_blank"
								rel="noopener noreferrer"
							>
								<Github aria-hidden="true" />
								{hero.secondaryCta}
							</a>
						</Button>
					</div>
				</div>

				<div className="relative w-full max-w-md justify-self-center md:w-[21rem] md:justify-self-end lg:w-[24rem] xl:w-[27rem]">
					<div className="relative pb-7">
						<figure className="feature-card island-shell hud-corners group relative rounded-2xl p-2">
							<div className="relative overflow-hidden rounded-xl bg-(--void-deep)">
								<img
									src="/bg1.jpg"
									alt="推开房门走向阳光花园的插画"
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
									<span>{hero.figures.door.caption}</span>
									<span className="font-mono text-[0.58rem] text-(--ink-soft)">
										{hero.figures.door.label}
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
										src="/bg2.jpg"
										alt="阳光洒落的石阶上，少年望着捧花的少女"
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
										<span>{hero.figures.steps.caption}</span>
										<span className="font-mono text-[0.48rem] text-(--ink-soft)">
											{hero.figures.steps.label}
										</span>
									</figcaption>
								</div>
							</div>
						</figure>
					</div>

					<div className="mt-3 flex items-center justify-center gap-3 md:justify-end">
						<div className="relative shrink-0">
							<CatEars className="absolute -top-3 left-1/2 w-11 -translate-x-1/2" />
							<div className="avatar-ring h-11 w-11">
								<img
									src="/avatar.png"
									alt="luhanxin 的头像"
									width={400}
									height={400}
									decoding="async"
									className="h-full w-full object-cover"
								/>
							</div>
						</div>
						<p className="font-mono text-[0.68rem] tracking-[0.12em] text-(--ink-soft)">
							{hero.avatar.handle}
							<span className="mx-1.5 text-(--sakura-deep)">/</span>
							{hero.avatar.note}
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
						入口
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
							最新日志
						</h2>
						<Link
							to="/blog"
							preload="intent"
							className="inline-flex items-center gap-1.5 font-mono text-xs text-(--sakura) no-underline"
						>
							全部日志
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
