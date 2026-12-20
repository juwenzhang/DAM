import { Link } from "@tanstack/react-router";
import { Github, LogOut, Sparkles } from "lucide-react";
import { Button } from "#/components/ui/button";
import { useM } from "#/lib/locale";
import { useViewer } from "./use-viewer";

function AuthShell({ children }: { children: React.ReactNode }) {
	const m = useM();
	return (
		<div className="relative page-wrap pt-14 pb-24">
			<div className="mx-auto grid max-w-5xl gap-10 md:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] md:items-center">
				<div>
					<p className="font-mono text-xs uppercase tracking-[0.24em] text-(--sakura-deep)">
						DAM · Personal Dev Hub
					</p>
					<h1 className="display-title mt-4 text-4xl font-bold leading-tight text-(--ink) md:text-5xl">
						{m.auth_shell_title()}
					</h1>
					<p className="mt-4 max-w-md text-sm leading-7 text-(--ink-soft)">
						{m.auth_shell_desc()}
					</p>
					<ul className="mt-6 space-y-3 text-sm text-(--ink-soft)">
						<li className="flex items-center gap-2">
							<Github
								size={16}
								className="text-(--sakura)"
								aria-hidden="true"
							/>
							{m.auth_shell_github()}
						</li>
						<li className="flex items-center gap-2">
							<Sparkles
								size={16}
								className="text-(--sakura)"
								aria-hidden="true"
							/>
							{m.auth_shell_owner()}
						</li>
					</ul>
				</div>
				<div className="island-shell hud-corners rounded-3xl p-6 md:p-8">
					{children}
				</div>
			</div>
		</div>
	);
}

function getOAuthErrorMessage(
	error: string | undefined,
	m: ReturnType<typeof useM>,
): string | null {
	if (!error) return null;
	switch (error) {
		case "not_configured":
			return m.auth_error_not_configured();
		case "oauth_cancelled":
			return m.auth_error_oauth_cancelled();
		case "state_mismatch":
			return m.auth_error_state_mismatch();
		default:
			return m.auth_error_oauth_failed();
	}
}

export function SignInPage({
	redirect,
	error,
}: {
	redirect?: string;
	error?: string;
}) {
	const m = useM();
	const { data: viewer } = useViewer();
	const errorMessage = getOAuthErrorMessage(error, m);

	if (viewer?.signedIn) {
		return (
			<AuthShell>
				<div className="text-center">
					{viewer.imageUrl ? (
						<img
							src={viewer.imageUrl}
							alt=""
							width={64}
							height={64}
							referrerPolicy="no-referrer"
							className="mx-auto h-16 w-16 rounded-2xl border border-(--chip-line) object-cover"
						/>
					) : (
						<div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
							<Github size={26} aria-hidden="true" />
						</div>
					)}
					<h2 className="display-title mt-4 text-2xl font-bold text-(--ink)">
						{viewer.name}
					</h2>
					<p className="mt-2 text-sm leading-6 text-(--ink-soft)">
						{viewer.isOwner ? m.auth_shell_owner() : m.auth_signed_in_desc()}
					</p>
					<div className="mt-6 flex flex-wrap items-center justify-center gap-3">
						<Button asChild>
							<Link to="/" preload="intent">
								{m.auth_back_home()}
							</Link>
						</Button>
						<form action="/api/auth/logout" method="post">
							<Button type="submit" variant="outline">
								<LogOut size={15} aria-hidden="true" />
								{m.auth_logout()}
							</Button>
						</form>
					</div>
				</div>
			</AuthShell>
		);
	}

	const redirectParam =
		redirect && redirect !== "/"
			? `?redirect=${encodeURIComponent(redirect)}`
			: "";
	const oauthHref = `/api/auth/github${redirectParam}`;

	return (
		<AuthShell>
			<div className="mb-4 text-center">
				<h2 className="display-title text-2xl font-bold text-(--ink)">
					{m.auth_sign_in_title()}
				</h2>
				<p className="mt-2 text-sm leading-6 text-(--ink-soft)">
					{m.auth_sign_in_subtitle()}
				</p>
			</div>
			{errorMessage && (
				<div
					role="alert"
					className="mb-4 rounded-xl border border-(--chip-line) bg-(--chip-bg) px-3.5 py-3 text-center text-xs leading-6 text-(--ink-soft)"
				>
					{errorMessage}
				</div>
			)}
			<Button asChild size="lg" className="w-full">
				<a href={oauthHref}>
					<Github size={18} aria-hidden="true" />
					{m.auth_github_login()}
				</a>
			</Button>
		</AuthShell>
	);
}
