import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "#/components/layout/PageHeader";
import { StatStrip } from "#/components/layout/StatStrip";
import { EXPERIENCE_ENTRIES } from "#/data/experience";
import { ExperienceTimeline } from "#/features/experience/components";
import { useM } from "#/lib/locale";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/internship")({
	head: () =>
		pageHead({
			title: m.internship_meta_title(),
			description: m.internship_meta_description(),
			path: "/internship",
			jsonLd: [
				jsonLdCollectionPage({
					name: m.internship_collection_name(),
					description: m.internship_meta_description(),
					path: "/internship",
				}),
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.internship_collection_name(), path: "/internship" },
				]),
			],
		}),
	component: InternshipPage,
});

function InternshipPage() {
	const m = useM();
	const entries = EXPERIENCE_ENTRIES.filter(
		(entry) => entry.type === "internship",
	);
	const companyCount = new Set(entries.map((e) => e.company)).size;
	const highlightCount = entries.reduce(
		(sum, e) => sum + e.highlights.length,
		0,
	);
	const stats = [
		{
			label: m.experience_stat_entries(),
			value: `${entries.length}`,
			icon: "folder-event",
		},
		{
			label: m.experience_stat_companies(),
			value: `${companyCount}`,
			icon: "folder-class",
		},
		{
			label: m.experience_stat_highlights(),
			value: `${highlightCount}`,
			icon: "folder-target",
		},
	];

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.internship_kicker()}
				title={m.internship_title()}
				sub={m.internship_sub()}
			/>
			<StatStrip items={stats} delay={140} />
			<main className="rise-in mt-10" style={{ animationDelay: "180ms" }}>
				<ExperienceTimeline entries={entries} />
			</main>
		</div>
	);
}
