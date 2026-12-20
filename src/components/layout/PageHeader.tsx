import type { ReactNode } from "react";

interface PageHeaderProps {
	kicker: string;
	title: string;
	sub?: ReactNode;
	action?: ReactNode;
	delay?: number;
}

export function PageHeader({
	kicker,
	title,
	sub,
	action,
	delay = 100,
}: PageHeaderProps) {
	return (
		<header className="rise-in" style={{ animationDelay: `${delay}ms` }}>
			<p className="island-kicker">{kicker}</p>
			<div className="mt-4 flex flex-wrap items-center justify-between gap-4">
				<h1 className="display-title neon-text text-3xl font-bold md:text-5xl">
					{title}
				</h1>
				{action && <div className="shrink-0">{action}</div>}
			</div>
			{sub && (
				<div className="mt-4 font-mono text-xs text-(--ink-soft)">{sub}</div>
			)}
			<hr className="neon-line mt-8" />
		</header>
	);
}
