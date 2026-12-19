import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PageHeader } from "#/components/layout/PageHeader";
import { StatStrip } from "#/components/layout/StatStrip";
import { EXPERIENCE_ENTRIES } from "#/data/experience";
import {
	ExperienceFilter,
	type ExperienceFilterKey,
	ExperienceTimeline,
} from "#/features/experience/components";
import { useM } from "#/lib/locale";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";
import { m } from "#/paraglide/messages";

export const Route = createFileRoute("/experience")({
	head: () =>
		pageHead({
			title: m.experience_meta_title(),
			description: m.experience_meta_description(),
			path: "/experience",
			jsonLd: [
				jsonLdCollectionPage({
					name: m.experience_collection_name(),
					description: m.experience_meta_description(),
					path: "/experience",
				}),
				jsonLdBreadcrumb([
					{ name: m.nav_home(), path: "/" },
					{ name: m.experience_collection_name(), path: "/experience" },
				]),
			],
		}),
	component: ExperiencePage,
});

function ExperiencePage() {
	const m = useM();
	const [filter, setFilter] = useState<ExperienceFilterKey>("all");

	const entries =
		filter === "all"
			? EXPERIENCE_ENTRIES
			: EXPERIENCE_ENTRIES.filter((entry) => entry.type === filter);

	const stats = [
		{
			label: m.experience_stat_total(),
			value: `${EXPERIENCE_ENTRIES.length}`,
			icon: "folder-event",
		},
		{
			label: m.experience_stat_full_time(),
			value: `${EXPERIENCE_ENTRIES.filter((e) => e.type === "full-time").length}`,
			icon: "folder-client",
		},
		{
			label: m.experience_stat_internship(),
			value: `${EXPERIENCE_ENTRIES.filter((e) => e.type === "internship").length}`,
			icon: "folder-class",
		},
		{
			label: m.experience_stat_part_time_contract(),
			value: `${EXPERIENCE_ENTRIES.filter((e) => e.type === "part-time" || e.type === "contract").length}`,
			icon: "folder-connection",
		},
	];

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker={m.experience_kicker()}
				title={m.experience_title()}
				sub={m.experience_sub()}
			/>
			<StatStrip items={stats} delay={140} />
			<div className="rise-in mt-8" style={{ animationDelay: "180ms" }}>
				<ExperienceFilter active={filter} onChange={setFilter} />
			</div>
			<main className="rise-in mt-8" style={{ animationDelay: "220ms" }}>
				<ExperienceTimeline entries={entries} />
			</main>
		</div>
	);
}
