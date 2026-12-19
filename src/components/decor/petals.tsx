import type { CSSProperties } from "react";

const PETALS = [
	{ id: "p01", left: "2%", duration: 18, delay: 0, scale: 0.95, drift: 42 },
	{ id: "p02", left: "5%", duration: 22, delay: 4.2, scale: 0.7, drift: -28 },
	{ id: "p03", left: "8.5%", duration: 15, delay: 9.1, scale: 1.08, drift: 52 },
	{ id: "p04", left: "12%", duration: 21, delay: 2.4, scale: 0.64, drift: -44 },
	{ id: "p05", left: "15.5%", duration: 17, delay: 7.6, scale: 0.9, drift: 36 },
	{
		id: "p06",
		left: "19%",
		duration: 14,
		delay: 11.2,
		scale: 1.02,
		drift: -56,
	},
	{
		id: "p07",
		left: "22.5%",
		duration: 24,
		delay: 1.2,
		scale: 0.68,
		drift: 44,
	},
	{ id: "p08", left: "26%", duration: 16, delay: 8.8, scale: 0.92, drift: -32 },
	{ id: "p09", left: "29.5%", duration: 20, delay: 5.4, scale: 1.1, drift: 54 },
	{ id: "p10", left: "33%", duration: 15, delay: 6.7, scale: 0.75, drift: -40 },
	{
		id: "p11",
		left: "36.5%",
		duration: 23,
		delay: 10.4,
		scale: 0.96,
		drift: 48,
	},
	{ id: "p12", left: "40%", duration: 17, delay: 3.3, scale: 0.66, drift: -50 },
	{
		id: "p13",
		left: "43.5%",
		duration: 19,
		delay: 9.8,
		scale: 1.04,
		drift: 38,
	},
	{ id: "p14", left: "47%", duration: 13, delay: 5.1, scale: 0.8, drift: -30 },
	{
		id: "p15",
		left: "50.5%",
		duration: 25,
		delay: 12.1,
		scale: 0.7,
		drift: 60,
	},
	{ id: "p16", left: "54%", duration: 16, delay: 7.9, scale: 0.9, drift: -42 },
	{
		id: "p17",
		left: "57.5%",
		duration: 18,
		delay: 2.2,
		scale: 1.06,
		drift: 34,
	},
	{
		id: "p18",
		left: "61%",
		duration: 21,
		delay: 10.9,
		scale: 0.64,
		drift: -48,
	},
	{
		id: "p19",
		left: "64.5%",
		duration: 14,
		delay: 6.4,
		scale: 0.98,
		drift: 52,
	},
	{ id: "p20", left: "68%", duration: 23, delay: 0.6, scale: 0.82, drift: -36 },
	{
		id: "p21",
		left: "71.5%",
		duration: 17,
		delay: 8.3,
		scale: 1.12,
		drift: 46,
	},
	{ id: "p22", left: "75%", duration: 20, delay: 4.7, scale: 0.72, drift: -54 },
	{
		id: "p23",
		left: "78.5%",
		duration: 15,
		delay: 11.6,
		scale: 0.94,
		drift: 40,
	},
	{ id: "p24", left: "82%", duration: 22, delay: 3.9, scale: 0.68, drift: -28 },
	{
		id: "p25",
		left: "85.5%",
		duration: 18,
		delay: 7.1,
		scale: 1.04,
		drift: 56,
	},
	{ id: "p26", left: "89%", duration: 14, delay: 1.9, scale: 0.78, drift: -44 },
	{ id: "p27", left: "92%", duration: 21, delay: 9.5, scale: 0.86, drift: 32 },
	{ id: "p28", left: "94.5%", duration: 16, delay: 5.8, scale: 1, drift: 50 },
	{
		id: "p29",
		left: "96.5%",
		duration: 24,
		delay: 12.4,
		scale: 0.6,
		drift: -38,
	},
	{ id: "p30", left: "98%", duration: 19, delay: 4.4, scale: 0.9, drift: 44 },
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
