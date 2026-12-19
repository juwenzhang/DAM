import type { CSSProperties } from "react";

const PETALS = [
	{ id: "p01", left: "3%", duration: 17, delay: 0, scale: 0.95, drift: 42 },
	{ id: "p02", left: "9%", duration: 22, delay: 4.2, scale: 0.7, drift: -28 },
	{ id: "p03", left: "16%", duration: 15, delay: 8.1, scale: 1.05, drift: 58 },
	{ id: "p04", left: "23%", duration: 20, delay: 2.4, scale: 0.75, drift: -44 },
	{ id: "p05", left: "30%", duration: 14, delay: 6.5, scale: 0.9, drift: 34 },
	{ id: "p06", left: "37%", duration: 23, delay: 1.2, scale: 0.65, drift: -52 },
	{ id: "p07", left: "44%", duration: 16, delay: 9.4, scale: 1.1, drift: 48 },
	{ id: "p08", left: "51%", duration: 19, delay: 3.6, scale: 0.8, drift: -36 },
	{ id: "p09", left: "58%", duration: 15, delay: 7.2, scale: 0.95, drift: 62 },
	{ id: "p10", left: "65%", duration: 21, delay: 5.4, scale: 0.7, drift: -24 },
	{ id: "p11", left: "72%", duration: 18, delay: 0.8, scale: 1.05, drift: 40 },
	{
		id: "p12",
		left: "79%",
		duration: 24,
		delay: 10.2,
		scale: 0.65,
		drift: -48,
	},
	{ id: "p13", left: "85%", duration: 16, delay: 4.8, scale: 0.9, drift: 32 },
	{ id: "p14", left: "90%", duration: 20, delay: 8.6, scale: 0.75, drift: -38 },
	{ id: "p15", left: "95%", duration: 14, delay: 2.8, scale: 1, drift: 54 },
	{ id: "p16", left: "98%", duration: 22, delay: 6.1, scale: 0.85, drift: -30 },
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
					key={petal.id}
					className="petal"
					style={
						{
							left: petal.left,
							animationDuration: `${petal.duration}s`,
							animationDelay: `${petal.delay}s`,
							scale: `${petal.scale}`,
							"--petal-drift": `${petal.drift}px`,
						} as CSSProperties
					}
				/>
			))}
		</div>
	);
}
