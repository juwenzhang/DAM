import { Check, Copy, ExternalLink } from "lucide-react";
import { useState } from "react";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "#/components/ui/dialog";

export type ContactKind = "qq" | "wechat";

const CONTACT_META: Record<
	ContactKind,
	{
		label: string;
		appName: string;
		valueLabel: string;
		icon: string;
		scheme: (value: string) => string;
	}
> = {
	qq: {
		label: "QQ",
		appName: "QQ",
		valueLabel: "QQ 号码",
		icon: "/icons/qq.svg",
		scheme: (value) => `tencent://message/?uin=${value}&Site=&Menu=yes`,
	},
	wechat: {
		label: "微信",
		appName: "微信",
		valueLabel: "微信号",
		icon: "/icons/wechat.svg",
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
	const [copied, setCopied] = useState(false);
	const meta = CONTACT_META[kind];
	const isWechat = kind === "wechat";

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
						<DialogTitle>{meta.label} 联系</DialogTitle>
						<DialogDescription>
							点击下方按钮唤起 {meta.appName}，或复制{meta.valueLabel}
						</DialogDescription>
					</div>
				</div>

				<div className="mt-5 flex items-center justify-between gap-3 rounded-xl border border-(--chip-line) bg-(--chip-bg) px-4 py-3">
					<div>
						<p className="island-kicker">{meta.valueLabel}</p>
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
						{copied ? "已复制" : "复制"}
					</button>
				</div>

				<div className="mt-5 flex flex-col gap-2 sm:flex-row">
					<a
						href={meta.scheme(value)}
						onClick={isWechat ? copy : undefined}
						className="inline-flex flex-1 items-center justify-center gap-2 rounded-lg bg-(--sakura) px-4 py-2.5 text-sm font-semibold text-(--primary-foreground) transition-opacity hover:opacity-90"
					>
						<ExternalLink size={15} aria-hidden="true" />
						唤起 {meta.appName}
					</a>
					<button
						type="button"
						onClick={() => onOpenChange(false)}
						className="rounded-lg border border-(--line) px-4 py-2.5 text-sm text-(--ink-soft) transition-colors hover:bg-(--chip-bg) hover:text-(--ink)"
					>
						关闭
					</button>
				</div>

				{isWechat && (
					<p className="mt-3 font-mono text-[0.66rem] leading-relaxed text-(--ink-soft)">
						提示：浏览器无法直接打开指定好友，唤起微信后请粘贴微信号搜索添加。
					</p>
				)}
			</DialogContent>
		</Dialog>
	);
}
