import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useM } from "#/lib/locale";

export function CopyButton({ text, label }: { text: string; label: string }) {
	const m = useM();
	const [copied, setCopied] = useState(false);

	const copy = async () => {
		try {
			await navigator.clipboard.writeText(text);
			setCopied(true);
			setTimeout(() => setCopied(false), 1500);
		} catch {
			// 剪贴板不可用时忽略
		}
	};

	return (
		<button
			type="button"
			onClick={copy}
			aria-label={m.mcp_copy_aria({ label })}
			className="inline-flex items-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1.5 font-mono text-[0.66rem] text-(--ink-soft) transition-colors hover:border-(--sakura) hover:text-(--sakura)"
		>
			{copied ? (
				<Check size={12} aria-hidden="true" />
			) : (
				<Copy size={12} aria-hidden="true" />
			)}
			{copied ? m.common_copied() : m.common_copy()}
		</button>
	);
}
