import { Link } from "@tanstack/react-router";
import { PawPrint } from "lucide-react";
import { PROFILE } from "#/data/profile";
import { SITE_COPY } from "#/data/site-copy";

const footerLinks = [
	{ href: "/blog", label: "博客" },
	{ href: "/projects", label: "作品集" },
	{ href: "/about", label: "关于" },
] as const;

export function Footer() {
	const year = new Date().getFullYear();

	return (
		<footer className="site-footer mt-20">
			<div className="page-wrap py-10 md:py-12">
				<div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
					{/* 签名落款 */}
					<div className="flex items-start gap-3">
						<span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
							<PawPrint size={16} aria-hidden="true" />
						</span>
						<div>
							<p className="display-title text-lg font-semibold text-(--ink)">
								DAM
								<span className="text-(--sakura-deep)"> · </span>
								{PROFILE.name}
							</p>
							{/* 签名文案 */}
							<p className="mt-1 text-sm text-(--ink-soft)">
								{SITE_COPY.footer.tagline}
							</p>
						</div>
					</div>

					{/* 关键链接 */}
					<nav aria-label="页脚导航">
						<ul className="flex flex-wrap items-center gap-5 text-sm">
							{footerLinks.map(({ href, label }) => (
								<li key={href}>
									<Link
										to={href}
										preload="intent"
										className="text-(--ink-soft) no-underline transition-colors hover:text-(--sakura)"
									>
										{label}
									</Link>
								</li>
							))}
						</ul>
					</nav>
				</div>

				{/* 底部 mono 元信息 */}
				<div className="mt-8 flex flex-col gap-1.5 border-t border-(--line) pt-4 font-mono text-[0.68rem] tracking-[0.08em] text-(--ink-soft) md:flex-row md:items-center md:justify-between">
					<p>
						© {year} {PROFILE.name}
						{" // "}
						{SITE_COPY.footer.copyrightNote}
					</p>
					<p>
						{SITE_COPY.footer.curiosity}
						<span className="mx-2 text-(--sakura-deep)">{"//"}</span>
						{SITE_COPY.footer.weather}
					</p>
				</div>
			</div>
		</footer>
	);
}
