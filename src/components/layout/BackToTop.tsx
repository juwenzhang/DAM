import { ArrowUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";

/** 回到顶部：全局右下角悬浮，滚动离开顶部后出现 */
export function BackToTop() {
	const m = useM();
	const [visible, setVisible] = useState(false);

	useEffect(() => {
		const onScroll = () => setVisible(window.scrollY > 240);
		onScroll();
		window.addEventListener("scroll", onScroll, { passive: true });
		return () => window.removeEventListener("scroll", onScroll);
	}, []);

	return (
		<button
			type="button"
			onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
			aria-label={m.back_to_top()}
			title={m.back_to_top()}
			aria-hidden={!visible}
			tabIndex={visible ? 0 : -1}
			className={cn(
				"back-to-top island-shell fixed right-20 bottom-16 z-50 inline-flex h-10 w-10 items-center justify-center rounded-full text-(--ink-soft) hover:text-(--sakura)",
				visible
					? "translate-y-0 opacity-100"
					: "pointer-events-none translate-y-3 opacity-0",
			)}
		>
			<ArrowUp size={17} aria-hidden="true" />
		</button>
	);
}
