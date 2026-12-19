import { useEffect, useRef } from "react";
import { useM } from "#/lib/locale";
import { cn } from "#/lib/utils";

const COPY_BTN_CLASS = "code-copy-btn";

/** 渲染 Markdown HTML，并在客户端增强：Mermaid 图表 + 代码块复制按钮 */
export function MarkdownContent({
	html,
	className,
}: {
	html: string;
	className?: string;
}) {
	const m = useM();
	const containerRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		const root = containerRef.current;
		if (!root || !html) return;

		let cancelled = false;
		const cleanups: Array<() => void> = [];

		// 1) 为每个代码块添加复制按钮
		const pres = Array.from(root.querySelectorAll("pre"));
		for (const pre of pres) {
			const container = pre.closest("figure") ?? pre.parentElement;
			if (!container) continue;
			if (container.querySelector(`.${COPY_BTN_CLASS}`)) continue;

			const button = document.createElement("button");
			button.type = "button";
			button.className = COPY_BTN_CLASS;
			button.setAttribute("aria-label", m.markdown_copy_code_aria());
			button.textContent = m.markdown_copy();

			let resetTimer: number | undefined;
			const onClick = async () => {
				const code = pre.textContent ?? "";
				try {
					await navigator.clipboard.writeText(code);
					button.textContent = m.markdown_copied();
					window.clearTimeout(resetTimer);
					resetTimer = window.setTimeout(() => {
						button.textContent = m.markdown_copy();
					}, 1500);
				} catch {
					// 剪贴板不可用时忽略
				}
			};

			button.addEventListener("click", onClick);
			container.appendChild(button);
			cleanups.push(() => {
				window.clearTimeout(resetTimer);
				button.removeEventListener("click", onClick);
				button.remove();
			});
		}

		// 2) 渲染 ```mermaid 图表（按需动态加载 mermaid）
		const mermaidNodes = Array.from(
			root.querySelectorAll<HTMLElement>(".mermaid"),
		);
		if (mermaidNodes.length > 0) {
			(async () => {
				try {
					const mermaid = (await import("mermaid")).default;
					if (cancelled) return;

					const themeAttr = document.documentElement.getAttribute("data-theme");
					const isLight =
						themeAttr === "light" ||
						(themeAttr !== "dark" &&
							window.matchMedia("(prefers-color-scheme: light)").matches);

					mermaid.initialize({
						startOnLoad: false,
						securityLevel: "strict",
						theme: isLight ? "default" : "dark",
						themeVariables: { fontSize: "13px" },
					});
					await mermaid.run({ nodes: mermaidNodes });
				} catch {
					// mermaid 渲染失败时保留原始代码文本
				}
			})();
		}

		return () => {
			cancelled = true;
			for (const cleanup of cleanups) cleanup();
		};
	}, [html, m]);

	return (
		<div
			ref={containerRef}
			className={cn("md-content prose max-w-none", className)}
			// biome-ignore lint/security/noDangerouslySetInnerHtml: HTML 已过 rehype-sanitize 处理
			dangerouslySetInnerHTML={{ __html: html }}
		/>
	);
}
