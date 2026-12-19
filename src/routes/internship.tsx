import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "#/components/layout/PageHeader";
import { StatStrip } from "#/components/layout/StatStrip";
import { EXPERIENCE_ENTRIES } from "#/data/experience";
import { ExperienceTimeline } from "#/features/experience/components";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/internship")({
	head: () =>
		pageHead({
			title: "实习经历 | DAM — luhanxin 的实习记录",
			description:
				"luhanxin 的实习经历记录：实习岗位、公司、所在部门、技术栈与项目成果。",
			path: "/internship",
			jsonLd: [
				jsonLdCollectionPage({
					name: "实习经历",
					description:
						"luhanxin 的实习经历记录：实习岗位、公司、所在部门、技术栈与项目成果。",
					path: "/internship",
				}),
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "实习经历", path: "/internship" },
				]),
			],
		}),
	component: InternshipPage,
});

function InternshipPage() {
	const entries = EXPERIENCE_ENTRIES.filter(
		(entry) => entry.type === "internship",
	);
	const companyCount = new Set(entries.map((e) => e.company)).size;
	const highlightCount = entries.reduce(
		(sum, e) => sum + e.highlights.length,
		0,
	);
	const stats = [
		["经历数", `${entries.length}`],
		["公司数", `${companyCount}`],
		["成果亮点", `${highlightCount}`],
	] as const;

	return (
		<div className="page-wrap pt-14 pb-24">
			<PageHeader
				kicker="Internship Log"
				title="实习经历"
				sub="INTERNSHIP TRANSMISSIONS"
			/>
			<StatStrip items={stats} delay={140} />
			<main className="rise-in mt-10" style={{ animationDelay: "180ms" }}>
				<ExperienceTimeline entries={entries} />
			</main>
		</div>
	);
}
