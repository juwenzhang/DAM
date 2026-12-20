import { createFileRoute } from "@tanstack/react-router";
import { ExternalLink, Github, Twitter } from "lucide-react";
import { Ornament } from "#/components/decor";
import { PageHeader } from "#/components/layout/PageHeader";
import { StatStrip } from "#/components/layout/StatStrip";
import { Badge } from "#/components/ui/badge";
import { Card } from "#/components/ui/card";
import { PROFILE } from "#/data/profile";
import { type Messages, useLocale, useM } from "#/lib/locale";
import {
	jsonLdBreadcrumb,
	jsonLdFaq,
	jsonLdPerson,
	jsonLdProfilePage,
	pageHead,
} from "#/lib/seo";
import { m } from "#/paraglide/messages";
import { getLocale } from "#/paraglide/runtime";

function getAboutFaq(t: Messages, locale: string) {
	const school = locale === "en" ? PROFILE.schoolEn : PROFILE.school;
	const focus = locale === "en" ? PROFILE.focusEn : PROFILE.focus;
	const separator = locale === "en" ? ", " : "、";
	const emailSeparator = locale === "en" ? " or " : " 或 ";

	return [
		{
			question: t.about_faq_q1(),
			answer: t.about_faq_a1({
				name: PROFILE.name,
				handle: PROFILE.handle,
				school,
				focus,
			}),
		},
		{
			question: t.about_faq_q2(),
			answer: t.about_faq_a2({
				stack: PROFILE.techStack.join(separator),
			}),
		},
		{
			question: t.about_faq_q3(),
			answer: t.about_faq_a3({
				emails: PROFILE.emails.join(emailSeparator),
				github: PROFILE.github,
			}),
		},
	] as const;
}

export const Route = createFileRoute("/about")({
	head: () => {
		const locale = getLocale();
		const faq = getAboutFaq(m, locale);
		return pageHead({
			title: m.about_meta_title(),
			description: m.about_meta_description(),
			path: "/about",
			type: "profile",
			jsonLd: [
				jsonLdProfilePage(),
				jsonLdPerson(),
				jsonLdFaq(
					faq.map((item) => ({
						question: item.question,
						answer: item.answer,
					})),
				),
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.nav_about(), path: "/about" },
				]),
			],
		});
	},
	component: AboutPageGated,
});

function AboutPageGated() {
	return (
		<div className="page-wrap pt-14 pb-24">
			<AboutPage />
		</div>
	);
}

function AboutPage() {
	const m = useM();
	const locale = useLocale();
	const school = locale === "en" ? PROFILE.schoolEn : PROFILE.school;
	const focus = locale === "en" ? PROFILE.focusEn : PROFILE.focus;
	const faq = getAboutFaq(m, locale);
	const stats = [
		{ label: m.home_stat_focus(), value: focus, icon: "folder-target" },
		{ label: m.home_stat_school(), value: school, icon: "folder-class" },
		{
			label: m.about_stat_birthday(),
			value: PROFILE.birthday,
			icon: "folder-event",
		},
		{
			label: m.about_stat_emails(),
			value: m.about_email_count({ count: `${PROFILE.emails.length}` }),
			icon: "folder-mail",
		},
	];

	return (
		<div>
			<PageHeader kicker="About" title={PROFILE.name} sub={m.about_sub()} />
			<p className="rise-in mt-6 max-w-2xl text-sm leading-7 text-(--ink-soft)">
				{m.about_intro({
					name: PROFILE.name,
					handle: PROFILE.handle,
					school,
					focus,
				})}
			</p>
			<StatStrip items={stats} delay={140} />

			<div
				className="rise-in mt-8 grid gap-5 md:grid-cols-2"
				style={{ animationDelay: "180ms" }}
			>
				<Card className="feature-card island-shell hud-corners rounded-2xl">
					<div className="p-6 md:p-7">
						<h2 className="island-kicker">{m.about_contact_heading()}</h2>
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
						<h2 className="island-kicker">{m.about_links_heading()}</h2>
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
									{m.social_juejin_title()}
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
					<h2 className="island-kicker">{m.about_tech_heading()}</h2>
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
					{m.about_faq_heading()}
				</h2>
				<div className="mt-4 space-y-3">
					{faq.map((item) => (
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
