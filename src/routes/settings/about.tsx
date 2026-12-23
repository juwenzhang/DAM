import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, ExternalLink, UserRound } from "lucide-react";
import { OwnerOnlyNotice } from "#/components/auth/AuthGate";
import { PageHeader } from "#/components/layout/PageHeader";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { Button } from "#/components/ui/button";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { AdminAboutPanel } from "#/modules/site/web/admin-about-panel";
import { getSiteAboutEditorFn } from "#/modules/site/web/functions";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/settings/about")({
	loader: async () => getSiteAboutEditorFn(),
	head: () =>
		pageHead({
			title: m.settings_about_meta_title(),
			description: m.settings_about_sub(),
			path: "/settings/about",
			noIndex: true,
		}),
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: SettingsAboutPage,
});

function SettingsAboutPage() {
	const m = useM();
	const data = Route.useLoaderData();

	if (!data.allowed || !data.about) {
		return (
			<div className="page-wrap pt-14 pb-24">
				<OwnerOnlyNotice />
			</div>
		);
	}

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.settings_about_kicker()}
				title={m.settings_about_title()}
				sub={m.settings_about_sub()}
				action={
					<div className="flex flex-wrap gap-2">
						<Button asChild variant="outline" size="sm">
							<Link
								to="/settings/manage"
								search={{ tab: "profile" }}
								preload="intent"
							>
								<UserRound size={14} aria-hidden="true" />
								{m.settings_about_edit_profile()}
							</Link>
						</Button>
						<Button asChild variant="outline" size="sm">
							<Link to="/about" preload="intent">
								<ExternalLink size={14} aria-hidden="true" />
								{m.settings_about_view()}
							</Link>
						</Button>
					</div>
				}
			/>

			<div className="mt-6">
				<Button asChild variant="ghost" size="sm">
					<Link to="/settings/manage" preload="intent">
						<ArrowLeft size={14} aria-hidden="true" />
						{m.settings_about_back()}
					</Link>
				</Button>
			</div>

			<div className="mt-5">
				<AdminAboutPanel initial={data.about} projects={data.projects} />
			</div>
		</div>
	);
}
