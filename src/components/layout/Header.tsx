import { Link, useLocation } from "@tanstack/react-router";
import { Github, Menu, Twitter, X } from "lucide-react";
import { useState } from "react";
import {
	ContactDialog,
	type ContactKind,
} from "#/components/layout/ContactDialog";
import { Button } from "#/components/ui/button";
import { PROFILE } from "#/data/profile";
import { cn } from "#/lib/utils";

const navItems = [
	{ href: "/", label: "首页" },
	{ href: "/blog", label: "博客" },
	{ href: "/projects", label: "作品集" },
	{ href: "/work", label: "工作" },
	{ href: "/internship", label: "实习" },
	{ href: "/experience", label: "时间线" },
	{ href: "/about", label: "关于" },
	// 后续阶段再启用: { href: '/stats', label: '统计看板' },
] as const;

/** 用 CSS mask 渲染单色品牌图标，颜色跟随 currentColor */
function MaskIcon({ src }: { src: string }) {
	return (
		<span
			aria-hidden="true"
			className="social-mask"
			style={{
				WebkitMaskImage: `url(${src})`,
				maskImage: `url(${src})`,
			}}
		/>
	);
}

/** 社交联系方式：X / GitHub / 掘金 / QQ / 微信 */
function SocialLinks({ className }: { className?: string }) {
	const [contact, setContact] = useState<{
		kind: ContactKind;
		value: string;
	} | null>(null);

	return (
		<>
			<div className={cn("flex items-center gap-1", className)}>
				<a
					href={PROFILE.twitter}
					target="_blank"
					rel="noopener noreferrer"
					aria-label="X (Twitter)"
					title={`X: @${PROFILE.twitter.split("/").pop()}`}
					className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
				>
					<Twitter size={17} aria-hidden="true" />
				</a>
				<a
					href={PROFILE.github}
					target="_blank"
					rel="noopener noreferrer"
					aria-label="GitHub"
					title={`GitHub: ${PROFILE.handle}`}
					className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
				>
					<Github size={18} aria-hidden="true" />
				</a>
				<a
					href={PROFILE.juejin}
					target="_blank"
					rel="noopener noreferrer"
					aria-label="掘金"
					title="稀土掘金"
					className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
				>
					<MaskIcon src="/icons/juejin.svg" />
				</a>
				{PROFILE.qq && (
					<button
						type="button"
						onClick={() => setContact({ kind: "qq", value: PROFILE.qq })}
						aria-label={`QQ：${PROFILE.qq}`}
						title={`QQ：${PROFILE.qq}`}
						className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
					>
						<MaskIcon src="/icons/qq.svg" />
					</button>
				)}
				{PROFILE.wechat && (
					<button
						type="button"
						onClick={() =>
							setContact({ kind: "wechat", value: PROFILE.wechat })
						}
						aria-label={`微信：${PROFILE.wechat}`}
						title={`微信：${PROFILE.wechat}`}
						className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
					>
						<MaskIcon src="/icons/wechat.svg" />
					</button>
				)}
			</div>
			<ContactDialog
				kind={contact?.kind ?? "qq"}
				value={contact?.value ?? ""}
				open={contact !== null}
				onOpenChange={(open) => {
					if (!open) setContact(null);
				}}
			/>
		</>
	);
}

export function Header() {
	const location = useLocation();
	const [menuOpen, setMenuOpen] = useState(false);

	const isActive = (href: string) =>
		href === "/"
			? location.pathname === "/"
			: location.pathname.startsWith(href);

	return (
		<header className="site-header sticky top-0 z-40 w-full border-b border-(--line)">
			<div className="page-wrap flex h-16 items-center justify-between gap-4">
				<Link
					to="/"
					preload="intent"
					className="flex items-center gap-3 no-underline"
					aria-label="首页"
					onClick={() => setMenuOpen(false)}
				>
					<span className="avatar-ring h-9 w-9 shrink-0">
						<img
							src="/avatar.png"
							alt=""
							className="h-full w-full object-cover"
						/>
					</span>
					<span className="flex flex-col leading-tight">
						<span className="display-title text-lg font-bold text-(--ink)">
							DAM
						</span>
						<span className="font-mono text-[0.66rem] uppercase tracking-[0.24em] text-(--sakura-deep)">
							Dev Hub
						</span>
					</span>
				</Link>

				<nav className="hidden md:flex items-center gap-7" aria-label="主导航">
					{navItems.map(({ href, label }) => (
						<Link
							key={href}
							to={href}
							preload="intent"
							className={`nav-link text-sm font-medium ${isActive(href) ? "is-active" : ""}`}
						>
							{label}
						</Link>
					))}
				</nav>

				<div className="flex items-center gap-1.5">
					<SocialLinks className="hidden sm:flex" />
					<Button
						variant="ghost"
						size="icon"
						className="md:hidden text-(--ink) hover:bg-(--chip-bg) hover:text-(--sakura)"
						aria-label={menuOpen ? "关闭菜单" : "打开菜单"}
						aria-expanded={menuOpen}
						onClick={() => setMenuOpen((open) => !open)}
					>
						{menuOpen ? <X aria-hidden="true" /> : <Menu aria-hidden="true" />}
					</Button>
				</div>
			</div>

			{menuOpen && (
				<nav
					className="md:hidden border-t border-(--line) py-3"
					aria-label="移动端导航"
				>
					<ul className="page-wrap flex flex-col gap-1">
						{navItems.map(({ href, label }) => (
							<li key={href}>
								<Link
									to={href}
									preload="intent"
									onClick={() => setMenuOpen(false)}
									className={`nav-link block py-2 text-sm font-medium ${isActive(href) ? "is-active" : ""}`}
								>
									{label}
								</Link>
							</li>
						))}
					</ul>
					<div className="page-wrap mt-3 border-t border-(--line) pt-3 sm:hidden">
						<SocialLinks />
					</div>
				</nav>
			)}
		</header>
	);
}
