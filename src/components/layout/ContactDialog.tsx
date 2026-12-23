import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";
import { useM } from "#/lib/locale";
import { socialIconUrl } from "#/modules/media/domain/imagekit-paths";

export type ContactKind = "qq" | "wechat";

const CONTACT_META: Record<
	ContactKind,
	{
		icon: string;
		scheme: (value: string) => string;
	}
> = {
	qq: {
		icon: socialIconUrl("qq.svg"),
		scheme: (value) => `tencent://message/?uin=${value}&Site=&Menu=yes`,
	},
	wechat: {
		icon: socialIconUrl("wechat.svg"),
		scheme: () => "weixin://",
	},
};

export function ContactDialog({
	kind,
	value,
	open,
	onOpenChange,
}: {
	kind: ContactKind;
	value: string;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const m = useM();
	const [copied, setCopied] = useState(false);
	const meta = CONTACT_META[kind];
	const isWechat = kind === "wechat";
	const appName = isWechat ? m.contact_app_wechat() : m.contact_app_qq();
	const valueLabel = isWechat
		? m.contact_wechat_value_label()
		: m.contact_qq_value_label();

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(value);
			setCopied(true);
			setTimeout(() => setCopied(false), 1600);
		} catch {
			// 剪贴板不可用时忽略
		}
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<div className="flex items-center gap-3 pr-8">
					<span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-(--chip-line) bg-(--chip-bg) text-(--sakura)">
						<span
							aria-hidden="true"
							className="social-mask h-5 w-5"
							style={{
								WebkitMaskImage: `url(${meta.icon})`,
								maskImage: `url(${meta.icon})`,
							}}
						/>
					</span>
					<div>
						<DialogTitle>
							{m.contact_dialog_title({ app: appName })}
						</DialogTitle>
						<DialogDescription>
							{m.contact_dialog_desc({ app: appName, valueLabel })}
						</DialogDescription>
					</div>
				</div>

				<div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-(--chip-line) bg-(--chip-bg) px-4 py-3">
					<div>
						<p className="island-kicker">{valueLabel}</p>
						<p className="mt-1 font-mono text-lg text-(--ink) select-all">
							{value}
						</p>
					</div>
					<button
						type="button"
						onClick={copy}
						className="inline-flex items-center gap-1.5 rounded-lg border border-(--chip-line) px-3 py-2 text-xs font-medium text-(--ink) transition-colors hover:bg-(--chip-bg) hover:text-(--sakura)"
					>
						{copied ? (
							<Check size={14} aria-hidden="true" />
						) : (
							<Copy size={14} aria-hidden="true" />
						)}
						{copied ? m.common_copied() : m.common_copy()}
					</button>
				</div>

				<div className="mt-5 flex flex-col gap-2 sm:flex-row">
					<a
						href={meta.scheme(value)}
						onClick={isWechat ? copy : undefined}
						className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-(--sakura) px-4 py-2.5 text-sm font-semibold text-(--primary-foreground) transition-opacity hover:opacity-90"
					>
						<ExternalLink size={15} aria-hidden="true" />
						{m.contact_open_app({ app: appName })}
					</a>
					<button
						type="button"
						onClick={() => onOpenChange(false)}
						className="rounded-lg border border-(--line) px-4 py-2.5 text-sm text-(--ink-soft) transition-colors hover:bg-(--chip-bg) hover:text-(--ink)"
					>
						{m.common_cancel()}
					</button>
				</div>

				{isWechat && (
					<p className="mt-3 font-mono text-[0.66rem] leading-relaxed text-(--ink-soft)">
						{m.contact_wechat_tip()}
					</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
