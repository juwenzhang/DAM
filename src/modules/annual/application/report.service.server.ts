import type {
	AnnualItem,
	AnnualReportInput,
	AnnualReportPatch,
	AnnualReportStatus,
	AnnualReportView,
	AnnualSectionInput,
	AnnualSectionKind,
	AnnualSectionView,
	AnnualVisibility,
} from "@dam/contracts/annual/report";
import {
	annualCoverImageUrl,
	annualReportSlug,
	getAnnualSectionPreset,
	isValidAnnualYear,
	normalizeAnnualYear,
} from "@dam/contracts/annual/report";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	AnnualSectionVisibility,
	PostVisibility,
	type Prisma,
	AnnualReportStatus as PrismaAnnualReportStatus,
} from "@dam/server-kit/generated/prisma/client";
import { parseMarkdown } from "#/modules/blog/infrastructure/markdown.server";

const SECTION_KEY_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function asStringArray(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	return value
		.filter((item): item is string => typeof item === "string")
		.map((item) => item.trim())
		.filter(Boolean);
}

function asItems(value: unknown): AnnualItem[] {
	if (!Array.isArray(value)) return [];
	const result: AnnualItem[] = [];
	for (const raw of value) {
		if (typeof raw !== "object" || raw === null) continue;
		const record = raw as Record<string, unknown>;
		const title = typeof record.title === "string" ? record.title.trim() : "";
		if (!title) continue;
		const item: AnnualItem = { title };
		if (typeof record.description === "string" && record.description.trim()) {
			item.description = record.description.trim();
		}
		if (typeof record.date === "string" && record.date.trim()) {
			item.date = record.date.trim();
		}
		if (typeof record.month === "number" && Number.isFinite(record.month)) {
			const month = Math.trunc(record.month);
			if (month >= 1 && month <= 12) item.month = month;
		}
		if (typeof record.link === "string" && record.link.trim()) {
			item.link = record.link.trim();
		}
		if (typeof record.image === "string" && record.image.trim()) {
			item.image = record.image.trim();
		}
		const tags = asStringArray(record.tags);
		if (tags.length > 0) item.tags = tags;
		result.push(item);
	}
	return result;
}

function normalizeSectionKind(
	kind: string | undefined,
	key: string,
): AnnualSectionKind {
	const preset = getAnnualSectionPreset(kind ?? key);
	return preset ? preset.key : "custom";
}

function normalizeSectionKey(key: string): string {
	const normalized = key.trim().toLowerCase();
	if (!SECTION_KEY_PATTERN.test(normalized)) {
		throw new Error("板块 key 只能包含小写字母、数字和连字符");
	}
	return normalized;
}

function normalizeSectionInput(
	section: AnnualSectionInput,
	index: number,
): {
	key: string;
	kind: AnnualSectionKind;
	title: string;
	titleEn: string;
	body: string;
	bodyEn: string;
	items: AnnualItem[];
	visibility: AnnualVisibility;
	sortOrder: number;
} {
	const key = normalizeSectionKey(section.key);
	const kind = normalizeSectionKind(section.kind, key);
	const preset = getAnnualSectionPreset(kind);
	const title = section.title.trim() || preset?.title || key;
	return {
		key,
		kind,
		title,
		titleEn: section.titleEn?.trim() || preset?.titleEn || "",
		body: section.body ?? "",
		bodyEn: section.bodyEn ?? "",
		items: asItems(section.items),
		visibility: section.visibility === "private" ? "private" : "public",
		sortOrder: section.order ?? index,
	};
}

function normalizeSections(sections: AnnualSectionInput[]) {
	const seen = new Set<string>();
	return sections.map((section, index) => {
		const normalized = normalizeSectionInput(section, index);
		if (seen.has(normalized.key)) {
			throw new Error(`板块 key 重复：${normalized.key}`);
		}
		seen.add(normalized.key);
		return normalized;
	});
}

async function renderSection(
	section: {
		id: string;
		key: string;
		kind: string;
		title: string;
		titleEn: string;
		body: string;
		bodyEn: string;
		items: unknown;
		visibility: AnnualSectionVisibility;
		sortOrder: number;
	},
	includePrivate: boolean,
): Promise<AnnualSectionView | null> {
	if (
		!includePrivate &&
		section.visibility === AnnualSectionVisibility.PRIVATE
	) {
		return null;
	}
	const [parsedBody, parsedBodyEn] = await Promise.all([
		section.body.trim() ? parseMarkdown(section.body) : Promise.resolve(null),
		section.bodyEn.trim()
			? parseMarkdown(section.bodyEn)
			: Promise.resolve(null),
	]);
	return {
		id: section.id,
		key: section.key,
		kind: normalizeSectionKind(section.kind, section.key),
		title: section.title,
		titleEn: section.titleEn,
		body: section.body,
		bodyEn: section.bodyEn,
		html: parsedBody?.html ?? "",
		htmlEn: parsedBodyEn?.html ?? "",
		items: asItems(section.items),
		visibility:
			section.visibility === AnnualSectionVisibility.PRIVATE
				? "private"
				: "public",
		order: section.sortOrder,
	};
}

async function mapReportView(
	report: {
		id: string;
		year: number;
		slug: string;
		title: string;
		titleEn: string;
		summary: string;
		summaryEn: string;
		keywords: unknown;
		coverImagePath: string | null;
		status: PrismaAnnualReportStatus;
		visibility: PostVisibility;
		publishedAt: Date | null;
		createdAt: Date;
		updatedAt: Date;
		sections: Array<{
			id: string;
			key: string;
			kind: string;
			title: string;
			titleEn: string;
			body: string;
			bodyEn: string;
			items: unknown;
			visibility: AnnualSectionVisibility;
			sortOrder: number;
		}>;
	},
	options: { includePrivateSections: boolean },
): Promise<AnnualReportView> {
	const renderedSections = await Promise.all(
		report.sections.map((section) =>
			renderSection(section, options.includePrivateSections),
		),
	);
	return {
		id: report.id,
		year: report.year,
		slug: report.slug,
		title: report.title,
		titleEn: report.titleEn,
		summary: report.summary,
		summaryEn: report.summaryEn,
		keywords: asStringArray(report.keywords),
		coverImagePath: report.coverImagePath,
		coverImageUrl: annualCoverImageUrl(report.coverImagePath),
		status:
			report.status === PrismaAnnualReportStatus.PUBLISHED
				? "published"
				: "draft",
		visibility:
			report.visibility === PostVisibility.PRIVATE ? "private" : "public",
		publishedAt: report.publishedAt?.toISOString() ?? null,
		createdAt: report.createdAt.toISOString(),
		updatedAt: report.updatedAt.toISOString(),
		sections: renderedSections.filter(
			(section): section is AnnualSectionView => section !== null,
		),
	};
}

const reportInclude = {
	sections: { orderBy: { sortOrder: "asc" as const } },
};

/** 公开年度列表：已发布 + 公开报告；默认只返回公开板块 */
export async function listPublishedAnnualReports(
	options: { includePrivateSections?: boolean } = {},
): Promise<AnnualReportView[]> {
	const prisma = getPrisma();
	const reports = await prisma.annualReport.findMany({
		where: {
			status: PrismaAnnualReportStatus.PUBLISHED,
			visibility: PostVisibility.PUBLIC,
		},
		orderBy: { year: "desc" },
		include: reportInclude,
	});
	return Promise.all(
		reports.map((report) =>
			mapReportView(report, {
				includePrivateSections: Boolean(options.includePrivateSections),
			}),
		),
	);
}

/** 后台 / MCP 视角：全部年度总结（草稿 + 私密板块） */
export async function listAllAnnualReports(): Promise<AnnualReportView[]> {
	const prisma = getPrisma();
	const reports = await prisma.annualReport.findMany({
		orderBy: { year: "desc" },
		include: reportInclude,
	});
	return Promise.all(
		reports.map((report) =>
			mapReportView(report, { includePrivateSections: true }),
		),
	);
}

export async function findAnnualReportByYear(
	yearInput: unknown,
	options: { includeDrafts?: boolean; includePrivateSections?: boolean } = {},
): Promise<AnnualReportView | null> {
	const year = normalizeAnnualYear(yearInput);
	if (year === null) return null;
	const prisma = getPrisma();
	const report = await prisma.annualReport.findUnique({
		where: { year },
		include: reportInclude,
	});
	if (!report) return null;
	if (
		!options.includeDrafts &&
		(report.status !== PrismaAnnualReportStatus.PUBLISHED ||
			report.visibility !== PostVisibility.PUBLIC)
	) {
		return null;
	}
	return mapReportView(report, {
		includePrivateSections: Boolean(options.includePrivateSections),
	});
}

export async function createAnnualReport(
	input: AnnualReportInput,
	authorLogin?: string,
): Promise<AnnualReportView> {
	if (!isValidAnnualYear(input.year)) {
		throw new Error("year 必须是 2000-2100 之间的整数");
	}
	const title = input.title.trim();
	if (!title) throw new Error("title 不能为空");
	const year = Math.trunc(input.year);
	const sections = normalizeSections(input.sections ?? []);
	const prisma = getPrisma();
	const existing = await prisma.annualReport.findUnique({
		where: { year },
		select: { year: true },
	});
	if (existing) {
		throw new Error(`${year} 年度总结已存在，请使用 update_annual_report`);
	}
	const created = await prisma.annualReport.create({
		data: {
			year,
			slug: annualReportSlug(year),
			title,
			titleEn: input.titleEn?.trim() ?? "",
			summary: input.summary?.trim() ?? "",
			summaryEn: input.summaryEn?.trim() ?? "",
			keywords: asStringArray(input.keywords),
			coverImagePath: input.coverImagePath?.trim() || null,
			visibility:
				input.visibility === "private"
					? PostVisibility.PRIVATE
					: PostVisibility.PUBLIC,
			authorLogin: authorLogin ?? null,
			sections: {
				create: sections.map((section) => ({
					...section,
					items: section.items as unknown as Prisma.InputJsonValue,
					visibility:
						section.visibility === "private"
							? AnnualSectionVisibility.PRIVATE
							: AnnualSectionVisibility.PUBLIC,
				})),
			},
		},
		include: reportInclude,
	});
	return mapReportView(created, { includePrivateSections: true });
}

export async function updateAnnualReport(
	yearInput: unknown,
	patch: AnnualReportPatch,
): Promise<AnnualReportView> {
	const year = normalizeAnnualYear(yearInput);
	if (year === null) throw new Error("无效的 year");
	const prisma = getPrisma();
	const existing = await prisma.annualReport.findUnique({
		where: { year },
		include: reportInclude,
	});
	if (!existing) throw new Error(`${year} 年度总结不存在`);
	if (patch.title !== undefined && !patch.title.trim()) {
		throw new Error("title 不能为空");
	}
	const data: Record<string, unknown> = {};
	if (patch.title !== undefined) data.title = patch.title.trim();
	if (patch.titleEn !== undefined) data.titleEn = patch.titleEn.trim();
	if (patch.summary !== undefined) data.summary = patch.summary.trim();
	if (patch.summaryEn !== undefined) data.summaryEn = patch.summaryEn.trim();
	if (patch.keywords !== undefined)
		data.keywords = asStringArray(patch.keywords);
	if (patch.coverImagePath !== undefined) {
		data.coverImagePath = patch.coverImagePath?.trim() || null;
	}
	if (patch.visibility !== undefined) {
		data.visibility =
			patch.visibility === "private"
				? PostVisibility.PRIVATE
				: PostVisibility.PUBLIC;
	}
	if (patch.sections !== undefined) {
		const sections = normalizeSections(patch.sections);
		data.sections = {
			deleteMany: {},
			create: sections.map((section) => ({
				...section,
				visibility:
					section.visibility === "private"
						? AnnualSectionVisibility.PRIVATE
						: AnnualSectionVisibility.PUBLIC,
			})),
		};
	}
	const updated = await prisma.annualReport.update({
		where: { year },
		data,
		include: reportInclude,
	});
	return mapReportView(updated, { includePrivateSections: true });
}

export async function upsertAnnualSection(
	yearInput: unknown,
	sectionInput: AnnualSectionInput,
): Promise<AnnualReportView> {
	const year = normalizeAnnualYear(yearInput);
	if (year === null) throw new Error("无效的 year");
	const prisma = getPrisma();
	const report = await prisma.annualReport.findUnique({
		where: { year },
		include: reportInclude,
	});
	if (!report) throw new Error(`${year} 年度总结不存在`);
	const normalized = normalizeSectionInput(sectionInput, 0);
	const existing = report.sections.find((item) => item.key === normalized.key);
	const nextOrder =
		sectionInput.order ??
		existing?.sortOrder ??
		report.sections.reduce((max, item) => Math.max(max, item.sortOrder), -1) +
			1;
	const visibility =
		normalized.visibility === "private"
			? AnnualSectionVisibility.PRIVATE
			: AnnualSectionVisibility.PUBLIC;
	await prisma.annualReportSection.upsert({
		where: { reportId_key: { reportId: report.id, key: normalized.key } },
		create: {
			reportId: report.id,
			key: normalized.key,
			kind: normalized.kind,
			title: normalized.title,
			titleEn: normalized.titleEn,
			body: normalized.body,
			bodyEn: normalized.bodyEn,
			items: normalized.items as unknown as Prisma.InputJsonValue,
			visibility,
			sortOrder: nextOrder,
		},
		update: {
			kind: normalized.kind,
			title: normalized.title,
			titleEn: normalized.titleEn,
			body: normalized.body,
			bodyEn: normalized.bodyEn,
			items: normalized.items as unknown as Prisma.InputJsonValue,
			visibility,
			sortOrder: nextOrder,
		},
	});
	return updateAnnualReport(year, {});
}

export async function publishAnnualReport(
	yearInput: unknown,
): Promise<AnnualReportView> {
	const year = normalizeAnnualYear(yearInput);
	if (year === null) throw new Error("无效的 year");
	const prisma = getPrisma();
	const existing = await prisma.annualReport.findUnique({
		where: { year },
		select: { id: true, publishedAt: true },
	});
	if (!existing) throw new Error(`${year} 年度总结不存在`);
	const report = await prisma.annualReport.update({
		where: { year },
		data: {
			status: PrismaAnnualReportStatus.PUBLISHED,
			publishedAt: existing.publishedAt ?? new Date(),
		},
		include: reportInclude,
	});
	return mapReportView(report, { includePrivateSections: true });
}

export async function deleteAnnualReport(yearInput: unknown): Promise<{
	year: number;
	deleted: boolean;
}> {
	const year = normalizeAnnualYear(yearInput);
	if (year === null) throw new Error("无效的 year");
	const prisma = getPrisma();
	const result = await prisma.annualReport.deleteMany({ where: { year } });
	return { year, deleted: result.count > 0 };
}

export type { AnnualReportStatus };
