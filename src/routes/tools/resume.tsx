import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowLeft, FileText } from "lucide-react";
import { PageSkeleton, RouteError } from "#/components/layout/RouteStates";
import { useM } from "#/lib/locale";
import { pageHead } from "#/lib/seo";
import { getResumeSessionFn } from "#/modules/resume/web/functions";
import { ResumeStudio } from "#/modules/resume/web/resume-studio";
import { m } from "#/paraglide/messages";

const signInCtaClass =
	"inline-flex items-center justify-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--sakura)/15 px-3 py-2 text-xs font-medium text-(--ink) no-underline transition hover:bg-(--sakura)/25";

export const Route = createFileRoute("/tools/resume")({
	head: () =>
		pageHead({
			title: m.resume_meta_title(),
			description: m.resume_meta_description(),
			path: "/tools/resume",
			noIndex: true,
		}),
	loader: async () => getResumeSessionFn(),
	pendingComponent: PageSkeleton,
	errorComponent: RouteError,
	component: ResumeRoutePage,
});

function ResumeRoutePage() {
	const { signedIn } = Route.useLoaderData();
	return signedIn ? <ResumeStudio /> : <ResumeSignInGate />;
}

function ResumeSignInGate() {
	const m = useM();
	return (
		<div className="flex min-h-dvh w-full items-center justify-center bg-(--void) px-4">
			<section className="island-shell hud-corners w-full max-w-lg rounded-2xl p-8 text-center">
				<Link
					to="/tools"
					className="inline-flex items-center gap-1.5 font-mono text-[0.68rem] text-(--ink-soft) no-underline hover:text-(--ink)"
				>
					<ArrowLeft size={13} aria-hidden="true" />
					{m.resume_back_tools()}
				</Link>
				<FileText
					className="mx-auto mt-6 text-(--sakura)"
					size={30}
					aria-hidden="true"
				/>
				<h1 className="display-title mt-4 text-2xl font-bold text-(--ink)">
					{m.resume_sign_in_title()}
				</h1>
				<p className="mx-auto mt-2 max-w-md text-sm leading-7 text-(--ink-soft)">
					{m.resume_sign_in_desc()}
				</p>
				<Link
					to="/sign-in"
					search={{ redirect: "/tools/resume" }}
					className={`${signInCtaClass} mt-6`}
				>
					{m.resume_sign_in_cta()}
				</Link>
			</section>
		</div>
	);
}
