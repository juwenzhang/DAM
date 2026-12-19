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
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/experience")({
	head: () =>
		pageHead({
			title: "经历时间线 | DAM — luhanxin 的工作与实习聚合时间线",
			description:
				"luhanxin 的完整经历时间线：聚合工作、实习、兼职与合同经历，支持按类型筛选查看。",
			path: "/experience",
			jsonLd: [
				jsonLdCollectionPage({
					name: "经历时间线",
					description:
						"luhanxin 的完整经历时间线：聚合工作、实习、兼职与合同经历，支持按类型筛选查看。",
					path: "/experience",
				}),
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "经历时间线", path: "/experience" },
				]),
			],
		}),
	component: ExperiencePage,
});

function ExperiencePage() {
	const [filter, setFilter] = useState<ExperienceFilterKey>("all");

	const entries =
		filter === "all"
			? EXPERIENCE_ENTRIES
			: EXPERIENCE_ENTRIES.filter((entry) => entry.type === filter);

	const stats = [
		["总记录", `${EXPERIENCE_ENTRIES.length}`],
		[
			"全职",
			`${EXPERIENCE_ENTRIES.filter((e) => e.type === "full-time").length}`,
		],
		[
			"实习",
			`${EXPERIENCE_ENTRIES.filter((e) => e.type === "internship").length}`,
		],
		[
			"兼职/合同",
			`${EXPERIENCE_ENTRIES.filter((e) => e.type === "part-time" || e.type === "contract").length}`,
		],
	] as const;

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker="Timeline"
				title="经历时间线"
				sub="ALL TRANSMISSIONS, FILTER BY TYPE"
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
