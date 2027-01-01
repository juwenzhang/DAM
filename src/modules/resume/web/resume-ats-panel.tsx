import type { AtsCheckId, AtsReport } from "@dam/domain/resume/ats";
import {
	AlertTriangle,
	CheckCircle2,
	Copy,
	Download,
	XCircle,
} from "lucide-react";
import { type Messages, useM } from "#/lib/locale";

const ghostButtonClass =
	"inline-flex items-center justify-center gap-1.5 rounded-lg border border-(--chip-line) bg-(--chip-bg) px-2.5 py-1.5 text-xs text-(--ink-soft) transition hover:text-(--ink) disabled:cursor-not-allowed disabled:opacity-50";

const CHECK_LABELS: Record<AtsCheckId, (m: Messages) => string> = {
	identity: (m) => m.resume_ats_check_identity(),
	contact: (m) => m.resume_ats_check_contact(),
	email: (m) => m.resume_ats_check_email(),
	content: (m) => m.resume_ats_check_content(),
	symbols: (m) => m.resume_ats_check_symbols(),
	order: (m) => m.resume_ats_check_order(),
	pages: (m) => m.resume_ats_check_pages(),
	duplicates: (m) => m.resume_ats_check_duplicates(),
};

export function ResumeAtsPanel({
	report,
	onCopy,
	onDownload,
}: {
	report: AtsReport;
	onCopy: () => void;
	onDownload: () => void;
}) {
	const m = useM();
	return (
		<div className="flex flex-col gap-4">
			<div className="island-shell rounded-xl p-4">
				<div className="flex items-center justify-between gap-3">
					<div>
						<h2 className="display-title text-sm font-bold text-(--ink)">
							{m.resume_ats_title()}
						</h2>
						<p className="mt-1 text-xs leading-5 text-(--ink-soft)">
							{m.resume_ats_hint()}
						</p>
					</div>
					<div className="shrink-0 text-right">
						<span className="display-title text-2xl font-bold text-(--sakura)">
							{m.resume_ats_score({ score: report.score })}
						</span>
					</div>
				</div>
				<ul className="mt-3 flex flex-col gap-1.5">
					{report.checks.map((check) => {
						const Icon =
							check.status === "pass"
								? CheckCircle2
								: check.status === "warn"
									? AlertTriangle
									: XCircle;
						const tone =
							check.status === "pass"
								? "text-emerald-500"
								: check.status === "warn"
									? "text-amber-500"
									: "text-(--sakura-deep)";
						let detail = "";
						if (check.detail === "symbols_found" && check.count) {
							detail = m.resume_ats_detail_symbols({ count: check.count });
						} else if (check.detail === "pages_too_many" && check.count) {
							detail = m.resume_ats_detail_pages({ count: check.count });
						} else if (check.detail === "duplicates_found" && check.count) {
							detail = m.resume_ats_detail_duplicates({ count: check.count });
						}
						return (
							<li
								key={check.id}
								className="flex items-start gap-2 rounded-lg border border-(--chip-line) bg-(--surface)/60 px-2.5 py-2 text-xs"
							>
								<Icon
									size={14}
									className={`mt-0.5 shrink-0 ${tone}`}
									aria-hidden="true"
								/>
								<span className="min-w-0 flex-1">
									<span className="font-medium text-(--ink)">
										{CHECK_LABELS[check.id](m)}
									</span>
									{detail && (
										<span className="ml-2 text-(--ink-soft)">{detail}</span>
									)}
								</span>
								<span className={`shrink-0 font-mono text-[0.62rem] ${tone}`}>
									{check.status === "pass"
										? m.resume_ats_pass()
										: check.status === "warn"
											? m.resume_ats_warn()
											: m.resume_ats_fail()}
								</span>
							</li>
						);
					})}
				</ul>
			</div>

			<div className="island-shell rounded-xl p-4">
				<div className="mb-2 flex flex-wrap items-center justify-between gap-2">
					<h2 className="display-title text-sm font-bold text-(--ink)">
						{m.resume_ats_text_title()}
					</h2>
					<div className="flex items-center gap-1.5">
						<button type="button" className={ghostButtonClass} onClick={onCopy}>
							<Copy size={12} aria-hidden="true" />
							{m.resume_btn_copy_ats()}
						</button>
						<button
							type="button"
							className={ghostButtonClass}
							onClick={onDownload}
						>
							<Download size={12} aria-hidden="true" />
							{m.resume_btn_download_ats()}
						</button>
					</div>
				</div>
				<pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-lg border border-(--chip-line) bg-(--surface) p-3 font-mono text-[0.68rem] leading-5 text-(--ink-soft)">
					{report.atsText || m.resume_empty_preview()}
				</pre>
			</div>
		</div>
	);
}
