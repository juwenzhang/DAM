import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink, Github, Twitter } from "lucide-react";
import { Ornament } from "#/components/decor";
import { PageHeader } from "#/components/layout/PageHeader";
import { StatStrip } from "#/components/layout/StatStrip";
import { Badge } from "#/components/ui/badge";
import { Card } from "#/components/ui/card";
import { PROFILE } from "#/data/profile";
import {
	jsonLdBreadcrumb,
	jsonLdFaq,
	jsonLdPerson,
	jsonLdProfilePage,
	pageHead,
} from "#/lib/seo";

const ABOUT_FAQ = [
	{
		question: "luhanxin 是谁？",
		answer:
			"luhanxin（juwenzhang）是重庆邮电大学学生，坐标北京，专注前端与全栈开发，维护个人数字枢纽 DAM，记录博客、作品集与工作实习经历。",
	},
	{
		question: "luhanxin 常用哪些技术栈？",
		answer: `日常使用 ${PROFILE.techStack.join("、")} 等技术栈，覆盖前端、后端、容器与跨端开发。`,
	},
	{
		question: "如何联系 luhanxin？",
		answer: `可以通过邮箱 ${PROFILE.emails.join(" 或 ")}、GitHub（${PROFILE.github}）或掘金联系。`,
	},
] as const;

export const Route = createFileRoute("/about")({
	head: () =>
		pageHead({
			title: "关于 luhanxin | DAM — 重庆邮电大学 · 前端 / 全栈开发者",
			description:
				"了解 luhanxin（juwenzhang）：重庆邮电大学学生，坐标北京，前端 / 全栈开发者。查看联系方式、技术栈与常见问题。",
			path: "/about",
			type: "profile",
			jsonLd: [
				jsonLdProfilePage(),
				jsonLdPerson(),
				jsonLdFaq(
					ABOUT_FAQ.map((item) => ({
						question: item.question,
						answer: item.answer,
					})),
				),
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "关于", path: "/about" },
				]),
			],
		}),
	component: AboutPage,
});

function AboutPage() {
	const stats = [
		["坐标", PROFILE.location],
		["学校", PROFILE.school],
		["生日", PROFILE.birthday],
		["邮箱", `${PROFILE.emails.length} 个`],
	] as const;

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker="About"
				title={PROFILE.name}
				sub="CQUPT // BEIJING // BUILT ON EARTH"
			/>
			<p className="rise-in mt-6 max-w-2xl text-sm leading-7 text-(--ink-soft)">
				{PROFILE.name}（{PROFILE.handle}
				）是{PROFILE.school}学生，坐标{PROFILE.location}
				，专注前端 / 全栈开发。这里收录了联系方式、技术栈与常见问题。
			</p>
			<StatStrip items={stats} delay={140} />

			<div
				className="rise-in mt-8 grid gap-5 md:grid-cols-2"
				style={{ animationDelay: "180ms" }}
			>
				<Card className="feature-card island-shell hud-corners rounded-2xl">
					<div className="p-6 md:p-7">
						<h2 className="island-kicker">联系方式</h2>
						<ul className="mt-4 space-y-3">
							{PROFILE.emails.map((email) => (
								<li key={email}>
									<a
										href={`mailto:${email}`}
										className="inline-flex items-center gap-2 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
									>
										{email}
										<ExternalLink size={12} aria-hidden="true" />
									</a>
								</li>
							))}
						</ul>
					</div>
				</Card>

				<Card className="feature-card island-shell hud-corners rounded-2xl">
					<div className="p-6 md:p-7">
						<h2 className="island-kicker">在线链接</h2>
						<ul className="mt-4 space-y-3">
							<li>
								<a
									href={PROFILE.github}
									target="_blank"
									rel="noopener noreferrer"
									className="inline-flex items-center gap-2 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
								>
									<Github size={13} aria-hidden="true" />
									github.com/{PROFILE.handle}
								</a>
							</li>
							<li>
								<a
									href={PROFILE.juejin}
									target="_blank"
									rel="noopener noreferrer"
									className="inline-flex items-center gap-2 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
								>
									<ExternalLink size={12} aria-hidden="true" />
									稀土掘金
								</a>
							</li>
							<li>
								<a
									href={PROFILE.twitter}
									target="_blank"
									rel="noopener noreferrer"
									className="inline-flex items-center gap-2 font-mono text-xs text-(--sakura) no-underline hover:text-(--blush)"
								>
									<Twitter size={13} aria-hidden="true" />
									x.com/luhanxin5
								</a>
							</li>
						</ul>
					</div>
				</Card>
			</div>

			<Ornament />
			<Card className="rise-in feature-card island-shell hud-corners rounded-2xl">
				<div className="p-6 md:p-7">
					<h2 className="island-kicker">技术栈</h2>
					<div className="mt-4 flex flex-wrap gap-2">
						{PROFILE.techStack.map((tech) => (
							<Badge
								key={tech}
								variant="outline"
								className="border-(--chip-line) bg-(--chip-bg) font-mono text-[0.7rem] text-(--ink-soft)"
							>
								{tech}
							</Badge>
						))}
					</div>
				</div>
			</Card>

			<section aria-labelledby="about-faq" className="rise-in mt-8">
				<h2 id="about-faq" className="island-kicker">
					常见问题
				</h2>
				<div className="mt-4 space-y-3">
					{ABOUT_FAQ.map((item) => (
						<details
							key={item.question}
							className="island-shell hud-corners rounded-xl p-4"
						>
							<summary className="cursor-pointer text-sm font-semibold text-(--ink)">
								{item.question}
							</summary>
							<p className="mt-2 text-sm leading-7 text-(--ink-soft)">
								{item.answer}
							</p>
						</details>
					))}
				</div>
			</section>
		</div>
	);
}
