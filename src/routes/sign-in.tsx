import { createFileRoute } from "@tanstack/react-router";
import { SignInPage } from "#/features/auth/auth-pages";
import { pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/sign-in")({
	validateSearch: (
		search: Record<string, unknown>,
	): { redirect?: string; error?: string } => {
		const result: { redirect?: string; error?: string } = {};
		if (typeof search.redirect === "string") result.redirect = search.redirect;
		if (typeof search.error === "string") result.error = search.error;
		return result;
	},
	head: () =>
		pageHead({
			title: `${m.auth_sign_in()} | DAM`,
			description: m.auth_sign_in_subtitle(),
			path: "/sign-in",
			noIndex: true,
		}),
	component: SignInRouteComponent,
});

function SignInRouteComponent() {
	const { redirect, error } = Route.useSearch();
	return <SignInPage redirect={redirect} error={error} />;
}
