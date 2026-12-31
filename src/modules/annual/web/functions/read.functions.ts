import type { AnnualReportView } from "@dam/contracts/annual/report";
import { createServerFn } from "@tanstack/react-start";

/** 公开年度总结列表：站长登录后可看到私密板块 */
export const listAnnualReportsFn = createServerFn({ method: "GET" }).handler(
	async (): Promise<AnnualReportView[]> => {
		const { getRequestActor } = await import(
			"#/modules/auth/application/actor.service.server"
		);
		const { isSignedInActor } = await import("@dam/contracts/auth/actor");
		const { listPublishedAnnualReports } = await import(
			"#/modules/annual/application/report.service.server"
		);
		const actor = await getRequestActor();
		const includePrivateSections = isSignedInActor(actor) && actor.isOwner;
		return listPublishedAnnualReports({ includePrivateSections });
	},
);
