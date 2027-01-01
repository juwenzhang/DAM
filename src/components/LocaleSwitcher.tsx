import { useRouter } from "@tanstack/react-router";
import { Languages } from "lucide-react";
import { useLocale, useM } from "#/lib/locale";
import { LOCALE_PREFERENCE_COOKIE } from "#/lib/locale-auto";
import { cn } from "#/lib/utils";
import { localizeHref } from "#/paraglide/runtime";

/**
 * 紧凑语言切换按钮：显示 中 / EN 并高亮当前语言。
 * 客户端只替换 URL（不刷新整页），保留 TanStack Query 缓存与页面状态，不会重新发数据请求。
 */
export function LocaleSwitcher({ className }: { className?: string }) {
	const router = useRouter();
	const currentLocale = useLocale();
	const m = useM();
	const isEnglish = currentLocale === "en";
	const nextLocale = isEnglish ? "zh-CN" : "en";
	const switchLabel = isEnglish
		? m.locale_switch_to_zh()
		: m.locale_switch_to_en();

	const switchLocale = () => {
		const currentHref = `${window.location.pathname}${window.location.search}${window.location.hash}`;
		const nextHref = localizeHref(currentHref, { locale: nextLocale });
		if (nextHref === currentHref) return;

		// 记住手动选择，避免下次访问被地区自动判定覆盖
		// biome-ignore lint/suspicious/noDocumentCookie: Cookie Store API 在 HTTP 本地开发与部分浏览器中不可用
		document.cookie = `${LOCALE_PREFERENCE_COOKIE}=${nextLocale}; path=/; max-age=31536000; samesite=lax`;
		router.history.replace(nextHref, router.history.location.state);
		// 立即同步浏览器地址栏，保证接下来的渲染里 getLocale() 已读到新 locale
		router.history.flush();
	};

	return (
		<button
			type="button"
			onClick={switchLocale}
			aria-label={switchLabel}
			title={switchLabel}
			className={cn(
				"inline-flex h-9 items-center gap-1 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2 font-mono text-[0.66rem] tracking-[0.06em] text-(--ink-soft) transition-colors hover:border-(--sakura) hover:text-(--sakura)",
				className,
			)}
		>
			<Languages size={13} aria-hidden="true" />
			<span className={isEnglish ? "opacity-45" : "text-(--sakura)"}>
				{m.locale_zh()}
			</span>
			<span className="opacity-30" aria-hidden="true">
				/
			</span>
			<span className={isEnglish ? "text-(--sakura)" : "opacity-45"}>
				{m.locale_en()}
			</span>
		</button>
	);
}
