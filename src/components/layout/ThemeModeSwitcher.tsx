import { Monitor, Moon, Sun } from "lucide-react";
import { useEffect, useState } from "react";
import { type Messages, useM } from "#/lib/locale";
import { cn } from "#/lib/utils";

function getThemeModes(m: Messages) {
	return [
		{ key: "dark", label: m.theme_dark(), icon: Moon },
		{ key: "light", label: m.theme_light(), icon: Sun },
		{ key: "system", label: m.theme_system(), icon: Monitor },
	] as const;
}

/** 全局主题切换：固定悬浮在左下角，不占用 Header 空间 */
export function ThemeModeSwitcher() {
	const m = useM();
	const [mode, setMode] = useState<string>("system");
	const themeModes = getThemeModes(m);

	useEffect(() => {
		const saved = document.documentElement.getAttribute("data-theme");
		if (saved) setMode(saved);
	}, []);

	const apply = (key: string) => {
		setMode(key);
		document.documentElement.setAttribute("data-theme", key);
		try {
			localStorage.setItem("dam-theme", key);
		} catch {
			// 隐私模式等场景下 localStorage 不可用，忽略即可
		}
	};

	return (
		<div className="fixed bottom-16 left-20 z-50 print:hidden">
			<fieldset className="island-shell m-0 flex items-center gap-1 rounded-full p-1">
				<legend className="sr-only">{m.theme_mode_label()}</legend>
				{themeModes.map(({ key, label, icon: Icon }) => (
					<button
						key={key}
						type="button"
						title={label}
						aria-label={label}
						aria-pressed={mode === key}
						onClick={() => apply(key)}
						className={cn(
							"flex h-8 w-8 items-center justify-center rounded-full border transition-colors",
							mode === key
								? "border-(--chip-line) bg-(--chip-bg) text-(--sakura)"
								: "border-transparent text-(--ink-soft) hover:text-(--ink)",
						)}
					>
						<Icon size={14} aria-hidden="true" />
					</button>
				))}
			</fieldset>
		</div>
	);
}
