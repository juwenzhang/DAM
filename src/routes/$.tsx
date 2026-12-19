import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Button } from "#/components/ui/button";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/$")({
	head: () =>
		pageHead({
			title: m.not_found_meta_title(),
			description: m.not_found_meta_description(),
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
	const m = useM();

	return (
		<div className="page-wrap py-28 text-center">
			<p className="island-kicker">404</p>
			<h1 className="display-title mt-4 text-3xl font-bold text-(--ink)">
				{m.not_found_heading()}
			</h1>
			<p className="mt-3 text-sm leading-7 text-(--ink-soft)">
				{m.not_found_body()}
			</p>
			<Button asChild className="mt-8">
				<Link to="/">{m.not_found_back_home()}</Link>
			</Button>
		</div>
	);
}
