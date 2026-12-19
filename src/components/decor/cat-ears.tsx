import { useId } from "react";
import { cn } from "#/lib/utils";

/** 猫耳装饰：奶白暖黄的自然猫耳，放在头像环上方 */
export function CatEars({ className }: { className?: string }) {
	const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
	const outerGradient = `cat-ear-outer-${uid}`;
	const innerGradient = `cat-ear-inner-${uid}`;

	return (
		<svg
			viewBox="0 0 140 78"
			aria-hidden="true"
			className={cn("cat-ears pointer-events-none overflow-visible", className)}
		>
			<defs>
				<linearGradient id={outerGradient} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0%" stopColor="#fffefb" />
					<stop offset="48%" stopColor="#fcf5e5" />
					<stop offset="100%" stopColor="#f3e4c5" />
				</linearGradient>
				<linearGradient id={innerGradient} x1="0" y1="0" x2="0" y2="1">
					<stop offset="0%" stopColor="#f5e2bd" />
					<stop offset="55%" stopColor="#ead09b" />
					<stop offset="100%" stopColor="#f4e3c5" />
				</linearGradient>
			</defs>

			<g className="cat-ear cat-ear--left">
				<path
					d="M35 62 C29 48 27 30 29 16 C31 8 38 6 43 12 C51 22 58 35 66 46 C54 53 44 58 35 62 Z"
					fill={`url(#${outerGradient})`}
					stroke="#d6bd94"
					strokeWidth="1.3"
					strokeLinejoin="round"
					strokeOpacity="0.7"
				/>
				<path
					className="cat-ear__inner"
					d="M43 57 C39 47 37 35 38 25 C39 19 43 18 47 23 C52 31 57 39 61 45 C55 50 49 54 43 57 Z"
					fill={`url(#${innerGradient})`}
					stroke="#e3cda6"
					strokeWidth="0.8"
					strokeOpacity="0.4"
				/>
				<path
					d="M42 58 C36 47 35 33 35 22"
					fill="none"
					stroke="#fffdf7"
					strokeWidth="1.4"
					strokeLinecap="round"
					opacity="0.65"
				/>
				<path
					d="M49 52 C46 46 44 40 44 35"
					fill="none"
					stroke="#fffaf0"
					strokeWidth="0.9"
					strokeLinecap="round"
					opacity="0.65"
				/>
				<path
					d="M55 49 C53 44 52 39 51 35"
					fill="none"
					stroke="#fffaf0"
					strokeWidth="0.9"
					strokeLinecap="round"
					opacity="0.55"
				/>
			</g>

			<g className="cat-ear cat-ear--right">
				<path
					d="M105 62 C111 48 113 30 111 16 C109 8 102 6 97 12 C89 22 82 35 74 46 C86 53 96 58 105 62 Z"
					fill={`url(#${outerGradient})`}
					stroke="#d6bd94"
					strokeWidth="1.3"
					strokeLinejoin="round"
					strokeOpacity="0.7"
				/>
				<path
					className="cat-ear__inner"
					d="M97 57 C101 47 103 35 102 25 C101 19 97 18 93 23 C88 31 83 39 79 45 C85 50 91 54 97 57 Z"
					fill={`url(#${innerGradient})`}
					stroke="#e3cda6"
					strokeWidth="0.8"
					strokeOpacity="0.4"
				/>
				<path
					d="M98 58 C104 47 105 33 105 22"
					fill="none"
					stroke="#fffdf7"
					strokeWidth="1.4"
					strokeLinecap="round"
					opacity="0.65"
				/>
				<path
					d="M91 52 C94 46 96 40 96 35"
					fill="none"
					stroke="#fffaf0"
					strokeWidth="0.9"
					strokeLinecap="round"
					opacity="0.65"
				/>
				<path
					d="M85 49 C87 44 88 39 89 35"
					fill="none"
					stroke="#fffaf0"
					strokeWidth="0.9"
					strokeLinecap="round"
					opacity="0.55"
				/>
			</g>

			<g transform="translate(17 22)">
				<path
					className="cat-ear__sparkle"
					d="M0 -4.5 L1.2 -1.2 L4.5 0 L1.2 1.2 L0 4.5 L-1.2 1.2 L-4.5 0 L-1.2 -1.2 Z"
					fill="#fff3d4"
				/>
			</g>
			<g transform="translate(123 21)">
				<path
					className="cat-ear__sparkle cat-ear__sparkle--right"
					d="M0 -4.5 L1.2 -1.2 L4.5 0 L1.2 1.2 L0 4.5 L-1.2 1.2 L-4.5 0 L-1.2 -1.2 Z"
					fill="#fff3d4"
				/>
			</g>
		</svg>
	);
}
