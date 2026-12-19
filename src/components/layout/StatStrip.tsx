interface StatStripProps {
	items: ReadonlyArray<readonly [string, string]>;
	delay?: number;
}

/** HUD 风格统计条：页面顶部的信息密度担当 */
export function StatStrip({ items, delay = 120 }: StatStripProps) {
	return (
		<section
			className="rise-in island-shell hud-corners mt-14 rounded-xl px-6 py-5"
			style={{ animationDelay: `${delay}ms` }}
		>
			<dl
				className="grid grid-cols-2 gap-5"
				style={{
					gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
				}}
			>
				{items.map(([label, value]) => (
					<div key={label}>
						<dt className="font-mono text-[0.7rem] tracking-[0.16em] text-(--ink-soft) uppercase">
							{label}
						</dt>
						<dd className="mt-1.5 font-mono text-xs text-(--blush)">{value}</dd>
					</div>
				))}
			</dl>
		</section>
	);
}
