import { useState } from "react";
import { useSiteProfile } from "#/modules/site/web/profile-context";

function TechLogo({ name, slug }: { name: string; slug: string }) {
	const [failed, setFailed] = useState(false);

	return (
		<span className="inline-flex shrink-0 items-center gap-2 rounded-full border border-(--chip-line) bg-(--chip-bg) px-3 py-1.5 font-mono text-xs text-(--ink-soft)">
			{failed ? null : (
				<img
					src={`https://cdn.simpleicons.org/${slug}`}
					alt=""
					loading="lazy"
					onError={() => setFailed(true)}
					className="h-3.5 w-3.5"
				/>
			)}
			{name}
		</span>
	);
}

/** 技术栈跑马灯：logo 素材来自 simple-icons（CC0），404 自动回退文字徽标 */
export function TechMarquee() {
	const profile = useSiteProfile();
	// 整列复制一份实现无缝循环（前半 = 后半，位移 -50% 才闭环）
	const items = [
		...profile.techLogos.map((tech) => ({ ...tech, id: `a-${tech.slug}` })),
		...profile.techLogos.map((tech) => ({ ...tech, id: `b-${tech.slug}` })),
	];

	return (
		<div className="marquee relative overflow-hidden py-2">
			<div className="marquee-track flex w-max gap-3">
				{items.map(({ id, name, slug }) => (
					<TechLogo key={id} name={name} slug={slug} />
				))}
			</div>
			<span
				aria-hidden="true"
				className="pointer-events-none absolute inset-y-0 left-0 w-16 bg-[linear-gradient(90deg,var(--void),transparent)]"
			/>
			<span
				aria-hidden="true"
				className="pointer-events-none absolute inset-y-0 right-0 w-16 bg-[linear-gradient(270deg,var(--void),transparent)]"
			/>
		</div>
	);
}
