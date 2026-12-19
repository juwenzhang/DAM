import { MaterialIcon } from "#/components/material-icon";
import { cn } from "#/lib/utils";

export interface StatStripItem {
	label: string;
	value: string;
	/** public/material-icons 下的 Material Icon Theme 图标名 */
	icon?: string;
}

interface StatStripProps {
	items: ReadonlyArray<StatStripItem>;
	delay?: number;
	className?: string;
}

/** HUD 风格统计条：与首页 GitHub 统计条一致的带图标卡片 */
export function StatStrip({ items, delay = 120, className }: StatStripProps) {
	return (
		<section
			className={cn(
				"rise-in island-shell hud-corners mt-14 rounded-2xl p-3 md:p-4",
				className,
			)}
			style={{ animationDelay: `${delay}ms` }}
		>
			<dl
				className="grid grid-cols-2 gap-2 md:gap-3"
				style={{
					gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))",
				}}
			>
				{items.map(({ label, value, icon }) => (
					<div
						key={label}
						className="group flex min-w-0 items-center gap-3 rounded-xl border border-(--line) bg-(--chip-bg) px-3 py-3 transition-colors hover:border-(--chip-line)"
					>
						{icon && (
							<span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-(--chip-line) bg-(--surface) p-1.5 transition-transform duration-200 group-hover:scale-110">
								<MaterialIcon name={icon} size={24} />
							</span>
						)}
						<div className="min-w-0">
							<dt className="font-mono text-[0.66rem] tracking-[0.16em] text-(--ink-soft) uppercase">
								{label}
							</dt>
							<dd className="mt-1 font-mono text-xs leading-5 break-words text-(--blush)">
								{value}
							</dd>
						</div>
					</div>
				))}
			</dl>
		</section>
	);
}
