import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Button } from "#/components/ui/button";
import { pageHead } from "#/lib/seo";

export const Route = createFileRoute("/$")({
	head: () =>
		pageHead({
			title: "页面不存在 | DAM",
			description:
				"这段信号不存在：页面可能已被移动或删除，回首页看看其他信号。",
			path: "/404",
			noIndex: true,
			canonical: false,
		}),
	loader: () => {
		throw notFound();
	},
	notFoundComponent: NotFound,
});

function NotFound() {
	return (
		<div className="page-wrap py-28 text-center">
			<p className="island-kicker">404</p>
			<h1 className="display-title mt-4 text-3xl font-bold text-(--ink)">
				这段信号不存在
			</h1>
			<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
				页面可能已被移动或删除，回首页看看其他信号。
			</p>
			<Button asChild className="mt-8">
				<Link to="/">返回首页</Link>
			</Button>
		</div>
	);
}
