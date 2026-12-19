import { cn } from "#/lib/utils";

/** 猫耳装饰：呼应头像的猫耳元素，放在头像环上方 */
export function CatEars({ className }: { className?: string }) {
	return (
		<svg
			viewBox="0 0 120 44"
			aria-hidden="true"
			className={cn("pointer-events-none", className)}
		>
			<path d="M28 40 L40 6 L58 32 Z" fill="var(--sakura)" opacity="0.9" />
			<path d="M62 32 L80 6 L92 40 Z" fill="var(--sakura)" opacity="0.9" />
			<path d="M35 33 L40 17 L49 30 Z" fill="var(--void)" opacity="0.5" />
			<path d="M71 30 L80 17 L85 33 Z" fill="var(--void)" opacity="0.5" />
		</svg>
	);
}
