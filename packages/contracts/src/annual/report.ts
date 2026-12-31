export type {
	AnnualItem,
	AnnualReportStatus,
	AnnualReportView,
	AnnualSectionKind,
	AnnualSectionPreset,
	AnnualSectionView,
	AnnualVisibility,
} from "@dam/domain/annual/report";
export {
	ANNUAL_SECTION_PRESETS,
	annualCoverImageUrl,
	annualReportPath,
	annualReportSlug,
	getAnnualSectionPreset,
	isValidAnnualYear,
	normalizeAnnualYear,
} from "@dam/domain/annual/report";

import type {
	AnnualItem,
	AnnualSectionKind,
	AnnualVisibility,
} from "@dam/domain/annual/report";

export type AnnualSectionInput = {
	key: string;
	kind?: AnnualSectionKind;
	title: string;
	titleEn?: string;
	body?: string;
	bodyEn?: string;
	items?: AnnualItem[];
	visibility?: AnnualVisibility;
	order?: number;
};

export type AnnualReportInput = {
	year: number;
	title: string;
	titleEn?: string;
	summary?: string;
	summaryEn?: string;
	keywords?: string[];
	coverImagePath?: string | null;
	visibility?: AnnualVisibility;
	sections?: AnnualSectionInput[];
};

export type AnnualReportPatch = {
	title?: string;
	titleEn?: string;
	summary?: string;
	summaryEn?: string;
	keywords?: string[];
	coverImagePath?: string | null;
	visibility?: AnnualVisibility;
	sections?: AnnualSectionInput[];
};
