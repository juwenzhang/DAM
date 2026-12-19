import type { ReactNode } from "react";

interface PageHeaderProps {
	kicker: string;
	title: string;
	sub?: ReactNode;
	delay?: number;
}

export function PageHeader({
	kicker,
	title,
	sub,
	delay = 100,
}: PageHeaderProps) {
	return (
		<header className="rise-in" style={{ animationDelay: `${delay}ms` }}>
			<p className="island-kicker">{kicker}</p>
			<h1 className="display-title neon-text mt-4 text-3xl font-bold md:text-5xl">
				{title}
			</h1>
			{sub && (
				<div className="mt-4 font-mono text-xs text-(--ink-soft)">{sub}</div>
			)}
			<hr className="neon-line mt-8" />
		</header>
	);
}
