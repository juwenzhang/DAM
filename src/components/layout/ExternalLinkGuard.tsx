import { ExternalLink } from "lucide-react";
import { useEffect, useState } from "react";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { useM } from "#/lib/locale";

interface PendingLink {
	url: string;
	host: string;
	newTab: boolean;
}

/**
 * 全站外链拦截：点击 http/https 外部链接时先弹自定义确认框，
 * 用户确认后才真正跳转。站内路由与 tencent:// / weixin:// 等自定义协议不受影响。
 */
export function ExternalLinkGuard() {
	const m = useM();
	const [pending, setPending] = useState<PendingLink | null>(null);

	useEffect(() => {
		const onClick = (event: MouseEvent) => {
			if (event.defaultPrevented || event.button !== 0) return;
			if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
				return;
			}

			const target = event.target as Element | null;
			const anchor = target?.closest?.("a[href]") as HTMLAnchorElement | null;
			if (!anchor) return;

			const href = anchor.getAttribute("href");
			if (!href) return;

			let url: URL;
			try {
				url = new URL(href, window.location.href);
			} catch {
				return;
			}

			if (url.protocol !== "http:" && url.protocol !== "https:") return;
			if (url.origin === window.location.origin) return;

			event.preventDefault();
			setPending({
				url: url.href,
				host: url.hostname,
				newTab: anchor.getAttribute("target") === "_blank",
			});
		};

		document.addEventListener("click", onClick, true);
		return () => document.removeEventListener("click", onClick, true);
	}, []);

	const proceed = () => {
		if (!pending) return;
		if (pending.newTab) {
			window.open(pending.url, "_blank", "noopener,noreferrer");
		} else {
			window.location.assign(pending.url);
		}
		setPending(null);
	};

	return (
		<Dialog
			open={pending !== null}
			onOpenChange={(open) => {
				if (!open) setPending(null);
			}}
		>
			<DialogContent>
				<div className="flex items-center gap-3 pr-8">
					<span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
						<ExternalLink size={20} aria-hidden="true" />
					</span>
					<div>
						<DialogTitle>{m.external_guard_title()}</DialogTitle>
						<DialogDescription>{m.external_guard_desc()}</DialogDescription>
					</div>
				</div>

				<div className="mt-5 rounded-xl border border-(--chip-line) bg-(--chip-bg) px-4 py-3">
					<p className="island-kicker">{m.external_guard_kicker()}</p>
					<p className="mt-1 font-mono text-sm text-(--sakura) break-all">
						{pending?.host}
					</p>
					<p className="mt-1 font-mono text-[0.68rem] text-(--ink-soft) break-all">
						{pending?.url}
					</p>
				</div>

				<div className="mt-5 flex flex-col gap-2 sm:flex-row">
					<button
						type="button"
						onClick={proceed}
						className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-(--sakura) px-4 py-2.5 text-sm font-semibold text-(--primary-foreground) transition-opacity hover:opacity-90"
					>
						<ExternalLink size={15} aria-hidden="true" />
						{m.external_guard_continue()}
					</button>
					<button
						type="button"
						onClick={() => setPending(null)}
						className="rounded-lg border border-(--line) px-4 py-2.5 text-sm text-(--ink-soft) transition-colors hover:bg-(--chip-bg) hover:text-(--ink)"
					>
						{m.common_cancel()}
					</button>
				</div>
			</DialogContent>
		</Dialog>
	);
}
