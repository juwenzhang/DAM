import { imagekitUrl, socialIconUrl } from "@dam/domain/media/imagekit-paths";
import { Link, useLocation } from "@tanstack/react-router";
import {
	ChevronDown,
	FileText,
	Github,
	KeyRound,
	LogIn,
	LogOut,
	Mail,
	Menu,
	Twitter,
	X,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { LocaleSwitcher } from "#/components/LocaleSwitcher";
import {
	ContactDialog,
	type ContactKind,
} from "#/components/layout/ContactDialog";
import { NotificationBell } from "#/components/layout/NotificationBell";
import { PwaInstallButton } from "#/components/pwa/PwaInstallButton";
import { Button } from "#/components/ui/button";
import { type Messages, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";
import { useViewer } from "#/modules/auth/web/use-viewer";
import { useSiteProfile } from "#/modules/site/web/profile-context";

function getNavItems(m: Messages) {
	return [
		{ href: "/", label: m.nav_home() },
		{ href: "/blog", label: m.nav_blog() },
		{ href: "/tools", label: m.nav_tools() },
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

const contactItemClass =
	"flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-(--ink) no-underline transition-colors hover:bg-(--chip-bg) hover:text-(--sakura)";

/** 联系方式下拉菜单：X / GitHub / 掘金 / QQ / 微信 */
function ContactMenu({ className }: { className?: string }) {
	const m = useM();
	const profile = useSiteProfile();
	const [menuOpen, setMenuOpen] = useState(false);
	const [contact, setContact] = useState<{
		kind: ContactKind;
		value: string;
	} | null>(null);
	const rootRef = useRef<HTMLDivElement>(null);
	const closeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	const clearCloseTimer = () => {
		if (closeTimerRef.current !== null) {
			clearTimeout(closeTimerRef.current);
			closeTimerRef.current = null;
		}
	};

	const openMenu = () => {
		clearCloseTimer();
		setMenuOpen(true);
	};

	const scheduleClose = () => {
		clearCloseTimer();
		closeTimerRef.current = setTimeout(() => {
			closeTimerRef.current = null;
			setMenuOpen(false);
		}, 180);
	};

	useEffect(
		() => () => {
			if (closeTimerRef.current !== null) {
				clearTimeout(closeTimerRef.current);
			}
		},
		[],
	);

	useEffect(() => {
		if (!menuOpen) return;
		const handlePointerDown = (event: PointerEvent) => {
			if (rootRef.current && !rootRef.current.contains(event.target as Node)) {
				setMenuOpen(false);
			}
		};
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === "Escape") setMenuOpen(false);
		};
		document.addEventListener("pointerdown", handlePointerDown);
		document.addEventListener("keydown", handleKeyDown);
		return () => {
			document.removeEventListener("pointerdown", handlePointerDown);
			document.removeEventListener("keydown", handleKeyDown);
		};
	}, [menuOpen]);

	const openContact = (kind: ContactKind, value: string) => {
		clearCloseTimer();
		setMenuOpen(false);
		setContact({ kind, value });
	};

	return (
		<>
			<div ref={rootRef} className={cn("relative", className)}>
				<button
					type="button"
					aria-haspopup="menu"
					aria-expanded={menuOpen}
					aria-label={m.header_contact_menu()}
					title={m.header_contact_menu()}
					onMouseEnter={openMenu}
					onMouseLeave={scheduleClose}
					onClick={() => {
						clearCloseTimer();
						setMenuOpen((open) => !open);
					}}
					className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-(--ink-soft) transition-colors hover:bg-(--chip-bg) hover:text-(--sakura)"
				>
					<Mail size={15} aria-hidden="true" />
					<span>{m.header_contact_menu()}</span>
					<ChevronDown
						size={13}
						aria-hidden="true"
						className={cn(
							"transition-transform duration-200",
							menuOpen && "rotate-180",
						)}
					/>
				</button>
				{menuOpen && (
					<div
						role="menu"
						aria-label={m.header_contact_menu()}
						className="absolute top-full right-0 z-50 w-56 pt-4"
						onMouseEnter={openMenu}
						onMouseLeave={scheduleClose}
					>
						<div className="island-shell hud-corners rounded-xl p-1.5 shadow-lg">
							<a
								role="menuitem"
								href={profile.twitter}
								target="_blank"
								rel="noopener noreferrer"
								title={`X: @${profile.twitter.split("/").pop()}`}
								onClick={() => setMenuOpen(false)}
								className={contactItemClass}
							>
								<Twitter size={15} aria-hidden="true" />
								<span>{m.social_twitter_label()}</span>
							</a>
							<a
								role="menuitem"
								href={profile.github}
								target="_blank"
								rel="noopener noreferrer"
								title={`GitHub: ${profile.handle}`}
								onClick={() => setMenuOpen(false)}
								className={contactItemClass}
							>
								<Github size={16} aria-hidden="true" />
								<span>{m.social_github_label()}</span>
							</a>
							<a
								role="menuitem"
								href={profile.juejin}
								target="_blank"
								rel="noopener noreferrer"
								title={m.social_juejin_title()}
								onClick={() => setMenuOpen(false)}
								className={contactItemClass}
							>
								<MaskIcon src={socialIconUrl("juejin.svg")} />
								<span>{m.social_juejin_label()}</span>
							</a>
							{profile.qq && (
								<button
									role="menuitem"
									type="button"
									aria-label={m.social_qq_label({ value: profile.qq })}
									onClick={() => openContact("qq", profile.qq)}
									className={contactItemClass}
								>
									<MaskIcon src={socialIconUrl("qq.svg")} />
									<span>{m.social_qq_name()}</span>
									<span className="ml-auto truncate font-mono text-[0.62rem] text-(--ink-soft)">
										{profile.qq}
									</span>
								</button>
							)}
							{profile.wechat && (
								<button
									role="menuitem"
									type="button"
									aria-label={m.social_wechat_label({
										value: profile.wechat,
									})}
									onClick={() => openContact("wechat", profile.wechat)}
									className={contactItemClass}
								>
									<MaskIcon src={socialIconUrl("wechat.svg")} />
									<span>{m.social_wechat_name()}</span>
									<span className="ml-auto truncate font-mono text-[0.62rem] text-(--ink-soft)">
										{profile.wechat}
									</span>
								</button>
							)}
						</div>
					</div>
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
				aria-label={m.nav_api_hub()}
				title={m.nav_api_hub()}
			>
				<Link to="/account/mcp/tokens" preload="intent">
					<KeyRound size={15} aria-hidden="true" />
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
					<ContactMenu className="hidden sm:block" />
					<PwaInstallButton />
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
						<ContactMenu />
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
