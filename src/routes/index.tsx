import { createFileRoute, Link } from "@tanstack/react-router";
import {
	ArrowRight,
	Briefcase,
	Github,
	GraduationCap,
	History,
	Info,
	MoveRight,
	Rocket,
	Terminal,
} from "lucide-react";
import {
	Ambient,
	CatEars,
	Ornament,
	Petals,
	TechMarquee,
} from "#/components/decor";
import { HomeSkeleton } from "#/components/layout/RouteStates";
import { Button } from "#/components/ui/button";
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
		icon: Terminal,
	},
	{
		href: "/projects",
		label: "作品集",
		desc: "从实验室到枢纽，做过的东西",
		icon: Rocket,
	},
	{
		href: "/work",
		label: "工作经历",
		desc: "全职 / 兼职 / 合同记录",
		icon: Briefcase,
	},
	{
		href: "/internship",
		label: "实习经历",
		desc: "实习旅程的起点",
		icon: GraduationCap,
	},
	{
		href: "/experience",
		label: "经历时间线",
		desc: "聚合所有经历，按类型筛选",
		icon: History,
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

	return (
		<div className="page-wrap pt-14 pb-20 md:pt-20">
			{/* Hero：自我介绍 + 头像 HUD 环 + 花瓣/光晕装饰 */}
			<section className="rise-in relative grid items-center gap-12 md:grid-cols-[1fr_auto]">
				<Ambient />
				<Petals />
				<div>
					<div className="flex items-center gap-4">
						<p className="island-kicker">Personal Dev Hub</p>
						<span className="inline-flex items-center gap-2 font-mono text-[0.72rem] uppercase tracking-[0.18em] text-(--ember)">
							<span className="status-dot" />
							Online
						</span>
					</div>
					<h1 className="display-title neon-text mt-5 text-4xl leading-tight font-bold tracking-tight md:text-6xl">
						你好，我是 luhanxin
					</h1>
					<p className="mt-5 max-w-xl text-base leading-8 text-(--ink-soft) md:text-lg">
						坐标北京、做前端 /
						全栈方向的开发者。把博客、作品集与工作经历做成一处持续更新的数字枢纽。
					</p>
					<div className="mt-8 flex flex-col gap-3 sm:flex-row">
						<Button asChild size="lg">
							<Link to="/blog">
								进入博客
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
								GitHub
							</a>
						</Button>
					</div>
				</div>

				<div className="relative justify-self-center md:justify-self-end">
					<CatEars className="absolute -top-6 left-1/2 w-24 -translate-x-1/2" />
					<div className="avatar-ring h-40 w-40 md:h-52 md:w-52">
						<img
							src="/avatar.png"
							alt="luhanxin 的头像"
							width={400}
							height={400}
							fetchPriority="high"
							decoding="async"
							className="h-full w-full object-cover"
						/>
					</div>
					<p className="mt-5 text-center font-mono text-[0.7rem] uppercase tracking-[0.22em] text-(--ink-soft)">
						juwenzhang {"//"} Node-01
					</p>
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
					{modules.map(({ href, label, desc, icon: Icon }) => (
						<Link
							key={href}
							to={href}
							preload="intent"
							className="feature-card island-shell hud-corners group flex items-start gap-4 rounded-xl p-5 no-underline"
						>
							<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
								<Icon size={18} aria-hidden="true" />
							</span>
							<span className="flex-1">
								<span className="display-title flex items-center justify-between text-sm font-bold text-(--ink)">
									{label}
									<MoveRight
										size={14}
										aria-hidden="true"
										className="text-(--sakura) transition-transform group-hover:translate-x-1"
									/>
								</span>
								<span className="mt-1 block text-xs leading-6 text-(--ink-soft)">
									{desc}
								</span>
							</span>
						</Link>
					))}
					<Link
						to="/about"
						preload="intent"
						className="feature-card island-shell hud-corners group flex items-start gap-4 rounded-xl p-5 no-underline"
					>
						<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
							<Info size={18} aria-hidden="true" />
						</span>
						<span className="flex-1">
							<span className="display-title flex items-center justify-between text-sm font-bold text-(--ink)">
								关于
								<MoveRight
									size={14}
									aria-hidden="true"
									className="text-(--sakura) transition-transform group-hover:translate-x-1"
								/>
							</span>
							<span className="mt-1 block text-xs leading-6 text-(--ink-soft)">
								学校 / 邮箱 / 掘金 / 技术栈
							</span>
						</span>
					</Link>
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
