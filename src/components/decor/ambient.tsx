/** 环境光晕：给 hero 区域加两层柔光，增加纵深 */
export function Ambient() {
	return (
		<div aria-hidden="true" className="pointer-events-none absolute inset-0">
			<span
				className="absolute -left-24 top-10 h-64 w-64 rounded-full blur-3xl opacity-50"
				style={{
					background:
						"radial-gradient(circle, color-mix(in oklab, var(--sakura) 22%, transparent), transparent 70%)",
				}}
			/>
			<span
				className="absolute right-0 top-40 h-72 w-72 rounded-full blur-3xl opacity-40"
				style={{
					background:
						"radial-gradient(circle, color-mix(in oklab, var(--ember) 16%, transparent), transparent 70%)",
				}}
			/>
		</div>
	);
}
