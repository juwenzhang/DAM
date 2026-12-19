import { createFileRoute } from "@tanstack/react-router";
import { PageHeader } from "#/components/layout/PageHeader";
import { StatStrip } from "#/components/layout/StatStrip";
import { EXPERIENCE_ENTRIES } from "#/data/experience";
import { ExperienceTimeline } from "#/features/experience/components";
import { jsonLdBreadcrumb, jsonLdCollectionPage, pageHead } from "#/lib/seo";

export const Route = createFileRoute("/work")({
	head: () =>
		pageHead({
			title: "工作经历 | DAM — luhanxin 的全职、兼职与合同经历",
			description:
				"luhanxin 的工作经历记录：全职、兼职与合同岗位，包含公司、角色、部门、技术栈与核心成果亮点。",
			path: "/work",
			jsonLd: [
				jsonLdCollectionPage({
					name: "工作经历",
					description:
						"luhanxin 的工作经历记录：全职、兼职与合同岗位，包含公司、角色、部门、技术栈与核心成果亮点。",
					path: "/work",
				}),
				jsonLdBreadcrumb([
					{ name: "首页", path: "/" },
					{ name: "工作经历", path: "/work" },
				]),
			],
		}),
	component: WorkPage,
});

function WorkPage() {
	const entries = EXPERIENCE_ENTRIES.filter(
		(entry) =>
			entry.type === "full-time" ||
			entry.type === "part-time" ||
			entry.type === "contract",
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
				kicker="Work Log"
				title="工作经历"
				sub="FULL-TIME · PART-TIME · CONTRACT"
			/>
			<StatStrip items={stats} delay={140} />
			<main className="rise-in mt-10" style={{ animationDelay: "180ms" }}>
				<ExperienceTimeline entries={entries} />
			</main>
		</div>
	);
}
