const PETALS = [
	{ left: "8%", duration: 14, delay: 0, scale: 1 },
	{ left: "22%", duration: 18, delay: 3, scale: 0.7 },
	{ left: "37%", duration: 12, delay: 6, scale: 0.9 },
	{ left: "52%", duration: 16, delay: 1.5, scale: 0.6 },
	{ left: "66%", duration: 13, delay: 4.5, scale: 0.8 },
	{ left: "81%", duration: 17, delay: 2, scale: 0.7 },
	{ left: "93%", duration: 15, delay: 5, scale: 0.9 },
] as const;

/** 飘落的花瓣粒子：纯 CSS 动画，容器需 relative + overflow-hidden */
export function Petals() {
	return (
		<div
			aria-hidden="true"
			className="pointer-events-none absolute inset-0 overflow-hidden"
		>
			{PETALS.map((petal) => (
				<span
					key={petal.left}
					className="petal"
					style={{
						left: petal.left,
						animationDuration: `${petal.duration}s`,
						animationDelay: `${petal.delay}s`,
						scale: `${petal.scale}`,
					}}
				/>
			))}
		</div>
	);
}
