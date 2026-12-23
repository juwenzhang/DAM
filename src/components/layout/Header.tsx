import { Link, useLocation } from "@tanstack/react-router";
import {
	FileText,
	Github,
	KeyRound,
	KeySquare,
	LogIn,
	LogOut,
	Menu,
	Twitter,
	X,
} from "lucide-react";
import { useState } from "react";
import { LocaleSwitcher } from "#/components/LocaleSwitcher";
import {
	ContactDialog,
	type ContactKind,
} from "#/components/layout/ContactDialog";
import { NotificationBell } from "#/components/layout/NotificationBell";
import { Button } from "#/components/ui/button";
import { type Messages, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import { useViewer } from "#/modules/auth/web/use-viewer";
import {
	imagekitUrl,
	socialIconUrl,
} from "#/modules/media/domain/imagekit-paths";
import { useSiteProfile } from "#/modules/site/web/profile-context";

function getNavItems(m: Messages) {
	return [
		{ href: "/", label: m.nav_home() },
		{ href: "/blog", label: m.nav_blog() },
		{ href: "/projects", label: m.nav_projects() },
		{ href: "/experience", label: m.nav_experience() },
		{ href: "/about", label: m.nav_about() },
		// 后续阶段再启用: { href: '/stats', label: m.nav_stats() },
	] as const;
}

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
	const m = useM();
	const profile = useSiteProfile();
	const [contact, setContact] = useState<{
		kind: ContactKind;
		value: string;
	} | null>(null);

	return (
		<>
			<div className={cn("flex items-center gap-1", className)}>
				<a
					href={profile.twitter}
					target="_blank"
					rel="noopener noreferrer"
					aria-label="X (Twitter)"
					title={`X: @${profile.twitter.split("/").pop()}`}
					className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
				>
					<Twitter size={17} aria-hidden="true" />
				</a>
				<a
					href={profile.github}
					target="_blank"
					rel="noopener noreferrer"
					aria-label="GitHub"
					title={`GitHub: ${profile.handle}`}
					className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
				>
					<Github size={18} aria-hidden="true" />
				</a>
				<a
					href={profile.juejin}
					target="_blank"
					rel="noopener noreferrer"
					aria-label={m.social_juejin_label()}
					title={m.social_juejin_title()}
					className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
				>
					<MaskIcon src={socialIconUrl("juejin.svg")} />
				</a>
				{profile.qq && (
					<button
						type="button"
						onClick={() => setContact({ kind: "qq", value: profile.qq })}
						aria-label={m.social_qq_label({ value: profile.qq })}
						title={m.social_qq_label({ value: profile.qq })}
						className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
					>
						<MaskIcon src={socialIconUrl("qq.svg")} />
					</button>
				)}
				{profile.wechat && (
					<button
						type="button"
						onClick={() =>
							setContact({ kind: "wechat", value: profile.wechat })
						}
						aria-label={m.social_wechat_label({ value: profile.wechat })}
						title={m.social_wechat_label({ value: profile.wechat })}
						className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-(--ink-soft) hover:bg-(--chip-bg) hover:text-(--sakura)"
					>
						<MaskIcon src={socialIconUrl("wechat.svg")} />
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

function AuthControls() {
	const m = useM();
	const { data: viewer } = useViewer();
	if (!viewer?.signedIn) {
		return (
			<div className="flex items-center gap-1.5">
				<Button asChild variant="outline" size="sm">
					<Link to="/sign-in" preload="intent">
						<LogIn size={14} aria-hidden="true" />
						{m.auth_sign_in()}
					</Link>
				</Button>
			</div>
		);
	}

	return (
		<div className="flex items-center gap-1.5">
			{viewer.imageUrl ? (
				<img
					src={viewer.imageUrl}
					alt=""
					width={32}
					height={32}
					referrerPolicy="no-referrer"
					className="h-8 w-8 rounded-lg border border-(--chip-line) object-cover"
				/>
			) : (
				<span className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
					<Github size={15} aria-hidden="true" />
				</span>
			)}
			<span className="hidden max-w-24 truncate text-xs text-(--ink-soft) lg:inline">
				{viewer.name}
			</span>
			<NotificationBell />
			<Button
				asChild
				variant="ghost"
				size="icon"
				aria-label={m.nav_my_posts()}
				title={m.nav_my_posts()}
			>
				<Link to="/account/posts" preload="intent">
					<FileText size={15} aria-hidden="true" />
				</Link>
			</Button>
			<Button
				asChild
				variant="ghost"
				size="icon"
				aria-label={m.nav_mcp_tokens()}
				title={m.nav_mcp_tokens()}
			>
				<Link to="/account/mcp/tokens" preload="intent">
					<KeyRound size={15} aria-hidden="true" />
				</Link>
			</Button>
			<Button
				asChild
				variant="ghost"
				size="icon"
				aria-label="API 密钥"
				title="API 密钥"
			>
				<Link to="/account/api-keys" preload="intent">
					<KeySquare size={15} aria-hidden="true" />
				</Link>
			</Button>
			<form action="/api/auth/logout" method="post">
				<Button
					type="submit"
					variant="ghost"
					size="icon"
					aria-label={m.auth_logout()}
					title={m.auth_logout()}
				>
					<LogOut size={14} aria-hidden="true" />
				</Button>
			</form>
		</div>
	);
}

export function Header() {
	const m = useM();
	const location = useLocation();
	const [menuOpen, setMenuOpen] = useState(false);
	const { data: viewer } = useViewer();
	const navItems = [
		...getNavItems(m),
		...(viewer?.isOwner
			? ([{ href: "/settings/manage", label: m.nav_manage() }] as const)
			: []),
	];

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
					aria-label={m.header_home_label()}
					onClick={() => setMenuOpen(false)}
				>
					<span className="avatar-ring h-9 w-9 shrink-0">
						<img
							src={imagekitUrl("dam-site/avatar.webp")}
							alt=""
							className="h-full w-full object-cover"
						/>
					</span>
					<span className="flex flex-col leading-tight">
						<span className="display-title text-lg font-bold text-(--ink)">
							DAM
						</span>
						<span className="font-mono text-[0.66rem] uppercase tracking-[0.24em] text-(--sakura-deep)">
							{m.header_brand_sub()}
						</span>
					</span>
				</Link>

				<nav
					className="hidden md:flex items-center gap-5 lg:gap-7"
					aria-label={m.header_main_nav()}
				>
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
					<LocaleSwitcher className="hidden sm:inline-flex" />
					<SocialLinks className="hidden sm:flex" />
					<AuthControls />
					<Button
						variant="ghost"
						size="icon"
						className="md:hidden text-(--ink) hover:bg-(--chip-bg) hover:text-(--sakura)"
						aria-label={menuOpen ? m.header_close_menu() : m.header_open_menu()}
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
					aria-label={m.header_mobile_nav()}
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
					<div className="page-wrap mt-3 flex items-center justify-between gap-3 border-t border-(--line) pt-3 sm:hidden">
						<SocialLinks />
						<LocaleSwitcher />
					</div>
					<div className="page-wrap mt-3 flex justify-end md:hidden">
						<AuthControls />
					</div>
				</nav>
			)}
		</header>
	);
}
