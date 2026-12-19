/** 分隔饰件：菱形节点 + 渐隐线，给 section 之间加节奏 */
export function Ornament() {
	return (
		<div className="my-10 flex items-center gap-3" aria-hidden="true">
			<span className="h-px flex-1 bg-[linear-gradient(90deg,transparent,var(--line-strong))]" />
			<span className="h-2 w-2 rotate-45 border border-(--sakura-deep)" />
			<span className="h-px flex-1 bg-[linear-gradient(90deg,var(--line-strong),transparent)]" />
		</div>
	);
}
