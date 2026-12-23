import { Link } from "@tanstack/react-router";
import { Github, LockKeyhole, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "#/components/ui/button";
import { useM } from "#/lib/locale";
import { useViewer } from "#/modules/auth/web/use-viewer";

export function GateCard({
	icon,
	title,
	description,
	showSignIn = true,
}: {
	icon: ReactNode;
	title: string;
	description: string;
	showSignIn?: boolean;
}) {
	const m = useM();
	return (
		<div className="island-shell hud-corners mx-auto max-w-xl rounded-2xl p-8 text-center md:p-10">
			<div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
				{icon}
			</div>
			<h2 className="display-title mt-5 text-2xl font-bold text-(--ink)">
				{title}
			</h2>
			<p className="mx-auto mt-3 max-w-md text-sm leading-7 text-(--ink-soft)">
				{description}
			</p>
			{showSignIn && (
				<div className="mt-6 flex flex-wrap items-center justify-center gap-3">
					<Button asChild size="lg">
						<Link to="/sign-in" preload="intent">
							<Github size={18} aria-hidden="true" />
							{m.auth_login_required_cta()}
						</Link>
					</Button>
				</div>
			)}
		</div>
	);
}

/** 内容门控：未登录只显示登录引导，登录后渲染完整内容 */
export function AuthGate({
	children,
	title,
	description,
}: {
	children: ReactNode;
	title?: string;
	description?: string;
}) {
	const m = useM();
	const { data: viewer, isPending } = useViewer();
	if (isPending) {
		return (
			<div className="island-shell hud-corners mx-auto max-w-xl rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
				{m.auth_signing_in()}
			</div>
		);
	}
	if (!viewer?.signedIn) {
		return (
			<GateCard
				icon={<LockKeyhole size={26} aria-hidden="true" />}
				title={title ?? m.auth_login_required_title()}
				description={description ?? m.auth_login_required_desc()}
			/>
		);
	}
	return <>{children}</>;
}

export function OwnerOnlyNotice() {
	const m = useM();
	return (
		<GateCard
			icon={<ShieldAlert size={26} aria-hidden="true" />}
			title={m.auth_owner_only_title()}
			description={m.auth_owner_only_desc()}
			showSignIn={false}
		/>
	);
}

/** 站长专属门控：结合服务端 Viewer 判断是否为站长 */
export function OwnerGate({ children }: { children: ReactNode }) {
	const m = useM();
	const { data: viewer, isPending } = useViewer();
	if (isPending) {
		return (
			<div className="island-shell hud-corners mx-auto max-w-xl rounded-2xl p-10 text-center text-sm text-(--ink-soft)">
				{m.auth_signing_in()}
			</div>
		);
	}
	if (!viewer?.signedIn) {
		return (
			<GateCard
				icon={<LockKeyhole size={26} aria-hidden="true" />}
				title={m.auth_login_required_title()}
				description={m.auth_owner_only_desc()}
			/>
		);
	}
	if (!viewer.isOwner) {
		return <OwnerOnlyNotice />;
	}
	return <>{children}</>;
}
