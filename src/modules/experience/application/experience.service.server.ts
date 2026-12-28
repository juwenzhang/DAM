import { type Actor, assertPrimaryOwnerActor } from "@dam/contracts/auth/actor";
import type {
	ExperienceAdminView,
	ExperienceCategory,
	ExperienceEntry,
	ExperienceLink,
	ExperienceType,
} from "@dam/domain/experience/experience";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "@dam/server-kit/cache/redis.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	type Prisma,
	type Experience as PrismaExperience,
	ExperienceCategory as PrismaExperienceCategory,
	ExperienceType as PrismaExperienceType,
} from "@dam/server-kit/generated/prisma/client";
import { z } from "zod";
import { EXPERIENCE_SEED_ENTRIES } from "#/modules/experience/seed/experience.seed";

const EXPERIENCE_CACHE_VERSION = "v1";
const EXPERIENCE_CACHE_TTL_SECONDS = 300;
const EXPERIENCE_CACHE_KEY = `site:experience:${EXPERIENCE_CACHE_VERSION}`;
const ADMIN_EXPERIENCE_CACHE_KEY = `site:experience:admin:${EXPERIENCE_CACHE_VERSION}`;

const CATEGORY_TO_DB: Record<ExperienceCategory, PrismaExperienceCategory> = {
	work: PrismaExperienceCategory.WORK,
	campus: PrismaExperienceCategory.CAMPUS,
	project: PrismaExperienceCategory.PROJECT,
	github: PrismaExperienceCategory.GITHUB,
};

const TYPE_TO_DB: Record<ExperienceType, PrismaExperienceType> = {
	"full-time": PrismaExperienceType.FULL_TIME,
	internship: PrismaExperienceType.INTERNSHIP,
	"part-time": PrismaExperienceType.PART_TIME,
	contract: PrismaExperienceType.CONTRACT,
};

function mapCategoryFromDb(
	value: PrismaExperienceCategory,
): ExperienceCategory {
	switch (value) {
		case PrismaExperienceCategory.CAMPUS:
			return "campus";
		case PrismaExperienceCategory.PROJECT:
			return "project";
		case PrismaExperienceCategory.GITHUB:
			return "github";
		default:
			return "work";
	}
}

function mapTypeFromDb(
	value: PrismaExperienceType | null,
): ExperienceType | undefined {
	switch (value) {
		case PrismaExperienceType.FULL_TIME:
			return "full-time";
		case PrismaExperienceType.INTERNSHIP:
			return "internship";
		case PrismaExperienceType.PART_TIME:
			return "part-time";
		case PrismaExperienceType.CONTRACT:
			return "contract";
		default:
			return undefined;
	}
}

function asStringArray(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function asLinks(value: unknown): ExperienceLink[] {
	if (!Array.isArray(value)) return [];
	const links: ExperienceLink[] = [];
	for (const item of value) {
		if (!item || typeof item !== "object") continue;
		const record = item as {
			label?: unknown;
			labelEn?: unknown;
			url?: unknown;
		};
		if (
			typeof record.label !== "string" ||
			typeof record.url !== "string" ||
			!record.label.trim() ||
			!record.url.trim()
		) {
			continue;
		}
		const labelEn =
			typeof record.labelEn === "string" && record.labelEn.trim()
				? record.labelEn.trim()
				: undefined;
		links.push({
			label: record.label.trim(),
			labelEn,
			url: record.url.trim(),
		});
	}
	return links;
}

function mapExperienceRow(row: PrismaExperience): ExperienceAdminView {
	return {
		id: row.id,
		category: mapCategoryFromDb(row.category),
		type: mapTypeFromDb(row.type),
		company: row.company,
		companyEn: row.companyEn || undefined,
		companyLogo: row.companyLogo,
		backgroundImage: row.backgroundImage || undefined,
		coverImage: row.coverImage || undefined,
		role: row.role,
		roleEn: row.roleEn || undefined,
		department: row.department,
		departmentEn: row.departmentEn || undefined,
		location: row.location,
		locationEn: row.locationEn || undefined,
		startDate: row.startDate,
		endDate: row.endDate,
		summary: row.summary,
		summaryEn: row.summaryEn || undefined,
		highlights: asStringArray(row.highlights),
		highlightsEn: asStringArray(row.highlightsEn),
		techStack: asStringArray(row.techStack),
		relatedProjectIds: asStringArray(row.relatedProjects),
		links: asLinks(row.links),
		visible: row.visible,
		sortOrder: row.sortOrder,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

function seedAdminViews(): ExperienceAdminView[] {
	return EXPERIENCE_SEED_ENTRIES.map((entry, index) => ({
		...entry,
		visible: true,
		sortOrder: index,
		createdAt: new Date(0).toISOString(),
		updatedAt: new Date(0).toISOString(),
	}));
}

const monthSchema = z
	.string()
	.trim()
	.regex(/^\d{4}-(0[1-9]|1[0-2])$/, "开始时间格式必须为 YYYY-MM");

const optionalMonthSchema = z
	.string()
	.trim()
	.max(7)
	.refine(
		(value) => !value || /^\d{4}-(0[1-9]|1[0-2])$/.test(value),
		"结束时间格式必须为 YYYY-MM 或留空",
	);

const linkSchema = z.object({
	label: z.string().trim().min(1, "链接名称不能为空").max(120),
	labelEn: z.string().trim().max(120).optional().default(""),
	url: z
		.string()
		.trim()
		.max(1000)
		.refine(
			(value) => /^https?:\/\//i.test(value),
			"链接 URL 必须以 http:// 或 https:// 开头",
		),
});

const experienceInputSchema = z.object({
	category: z.enum(["work", "campus", "project", "github"]),
	type: z
		.enum(["full-time", "internship", "part-time", "contract"])
		.nullable()
		.optional(),
	company: z.string().trim().min(1, "请填写公司或组织名称").max(160),
	companyEn: z.string().trim().max(160).optional().default(""),
	companyLogo: z.string().trim().max(1000).optional().default(""),
	backgroundImage: z.string().trim().max(1000).optional().default(""),
	coverImage: z.string().trim().max(1000).optional().default(""),
	role: z.string().trim().min(1, "请填写角色名称").max(160),
	roleEn: z.string().trim().max(160).optional().default(""),
	department: z.string().trim().max(160).optional().default(""),
	departmentEn: z.string().trim().max(160).optional().default(""),
	location: z.string().trim().max(160).optional().default(""),
	locationEn: z.string().trim().max(160).optional().default(""),
	startDate: monthSchema,
	endDate: optionalMonthSchema.optional().default(""),
	summary: z.string().trim().max(5000).optional().default(""),
	summaryEn: z.string().trim().max(5000).optional().default(""),
	highlights: z
		.array(z.string().trim().min(1).max(500))
		.max(50)
		.optional()
		.default([]),
	highlightsEn: z
		.array(z.string().trim().min(1).max(500))
		.max(50)
		.optional()
		.default([]),
	techStack: z
		.array(z.string().trim().min(1).max(80))
		.max(50)
		.optional()
		.default([]),
	relatedProjectIds: z
		.array(z.string().trim().min(1).max(200))
		.max(50)
		.optional()
		.default([]),
	links: z.array(linkSchema).max(30).optional().default([]),
	visible: z.boolean().optional().default(true),
});

type ExperienceInput = z.infer<typeof experienceInputSchema>;

function parseExperienceInput(data: unknown): ExperienceInput {
	const parsed = experienceInputSchema.safeParse(data);
	if (!parsed.success) {
		throw new Error(
			parsed.error.issues
				.map((issue) => issue.message)
				.filter(Boolean)
				.join("；") || "经历数据校验失败",
		);
	}
	return parsed.data;
}

function experienceDbData(input: ExperienceInput) {
	return {
		category: CATEGORY_TO_DB[input.category],
		type: input.type ? TYPE_TO_DB[input.type] : null,
		company: input.company,
		companyEn: input.companyEn,
		companyLogo: input.companyLogo,
		backgroundImage: input.backgroundImage,
		coverImage: input.coverImage,
		role: input.role,
		roleEn: input.roleEn,
		department: input.department,
		departmentEn: input.departmentEn,
		location: input.location,
		locationEn: input.locationEn,
		startDate: input.startDate,
		endDate: input.endDate || null,
		summary: input.summary,
		summaryEn: input.summaryEn,
		highlights: input.highlights,
		highlightsEn: input.highlightsEn,
		techStack: input.techStack,
		relatedProjects: input.relatedProjectIds,
		links: input.links.map((link) => ({
			label: link.label,
			labelEn: link.labelEn || undefined,
			url: link.url,
		})),
		visible: input.visible,
	};
}

async function invalidateExperienceCache(): Promise<void> {
	await Promise.all([
		deleteCacheKey(EXPERIENCE_CACHE_KEY),
		deleteCacheKey(ADMIN_EXPERIENCE_CACHE_KEY),
	]);
}

/** 公开经历数据：Redis → PostgreSQL → seed fallback（仅 visible；项目经历由 Project 表派生） */
export async function getPublicExperiences(): Promise<ExperienceEntry[]> {
	try {
		const cached = await cacheGetJson<ExperienceEntry[]>(EXPERIENCE_CACHE_KEY);
		if (Array.isArray(cached)) return cached;
	} catch {
		// ignore cache errors
	}
	try {
		const prisma = getPrisma();
		const rows = await prisma.experience.findMany({
			where: { visible: true },
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		});
		const entries: ExperienceEntry[] = rows.map((row) => {
			const {
				id,
				category,
				type,
				company,
				companyEn,
				companyLogo,
				backgroundImage,
				coverImage,
				role,
				roleEn,
				department,
				departmentEn,
				location,
				locationEn,
				startDate,
				endDate,
				summary,
				summaryEn,
				highlights,
				highlightsEn,
				techStack,
				relatedProjectIds,
				links,
			} = mapExperienceRow(row);
			return {
				id,
				category,
				type,
				company,
				companyEn,
				companyLogo,
				backgroundImage,
				coverImage,
				role,
				roleEn,
				department,
				departmentEn,
				location,
				locationEn,
				startDate,
				endDate,
				summary,
				summaryEn,
				highlights,
				highlightsEn,
				techStack,
				relatedProjectIds,
				links,
			};
		});
		await cacheSetJson(
			EXPERIENCE_CACHE_KEY,
			entries,
			EXPERIENCE_CACHE_TTL_SECONDS,
		);
		return entries;
	} catch (error) {
		console.warn(
			"[experience] 读取经历失败，回退静态 seed：",
			error instanceof Error ? error.message : error,
		);
		return EXPERIENCE_SEED_ENTRIES;
	}
}

/** 站长后台经历列表（含隐藏项与排序信息） */
export async function getAdminExperiences(
	actor: Actor,
): Promise<ExperienceAdminView[]> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可查看经历后台");
	try {
		const cached = await cacheGetJson<ExperienceAdminView[]>(
			ADMIN_EXPERIENCE_CACHE_KEY,
		);
		if (Array.isArray(cached)) return cached;
	} catch {
		// ignore cache errors
	}
	try {
		const prisma = getPrisma();
		const rows = await prisma.experience.findMany({
			orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
		});
		const entries = rows.map(mapExperienceRow);
		await cacheSetJson(
			ADMIN_EXPERIENCE_CACHE_KEY,
			entries,
			EXPERIENCE_CACHE_TTL_SECONDS,
		);
		return entries;
	} catch (error) {
		console.warn(
			"[experience] 读取后台经历失败，回退静态 seed：",
			error instanceof Error ? error.message : error,
		);
		return seedAdminViews();
	}
}

export async function createExperience(
	data: unknown,
	actor: Actor,
): Promise<ExperienceAdminView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可创建经历");
	const input = parseExperienceInput(data);
	const prisma = getPrisma();
	const max = await prisma.experience.aggregate({ _max: { sortOrder: true } });
	const row = await prisma.experience.create({
		data: {
			...experienceDbData(input),
			sortOrder: (max._max.sortOrder ?? -1) + 1,
		},
	});
	await invalidateExperienceCache();
	return mapExperienceRow(row);
}

export async function updateExperience(
	id: string,
	data: unknown,
	actor: Actor,
): Promise<ExperienceAdminView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可更新经历");
	const input = parseExperienceInput(data);
	const prisma = getPrisma();
	const existing = await prisma.experience.findUnique({ where: { id } });
	if (!existing) throw new Error("经历不存在");
	const row = await prisma.experience.update({
		where: { id },
		data: experienceDbData(input),
	});
	await invalidateExperienceCache();
	return mapExperienceRow(row);
}

export async function deleteExperience(
	id: string,
	actor: Actor,
): Promise<boolean> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可删除经历");
	const prisma = getPrisma();
	const deleted = await prisma.experience.deleteMany({ where: { id } });
	if (deleted.count > 0) await invalidateExperienceCache();
	return deleted.count > 0;
}

export async function reorderExperiences(
	ids: string[],
	actor: Actor,
): Promise<boolean> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可调整经历顺序");
	if (!Array.isArray(ids) || ids.length === 0) return false;
	const uniqueIds = Array.from(
		new Set(ids.filter((id) => typeof id === "string" && id)),
	);
	if (uniqueIds.length === 0) return false;
	const prisma = getPrisma();
	await prisma.$transaction(
		uniqueIds.map((id, index) =>
			prisma.experience.updateMany({
				where: { id },
				data: { sortOrder: index },
			}),
		),
	);
	await invalidateExperienceCache();
	return true;
}

/** 幂等初始化：把静态 seed 写入数据库；已存在的 seedKey 不覆盖后台编辑内容 */
export async function seedExperiencesFromDefaults(): Promise<number> {
	const prisma = getPrisma();
	let createdCount = 0;
	let linksUpdated = false;
	for (let index = 0; index < EXPERIENCE_SEED_ENTRIES.length; index += 1) {
		const seed = EXPERIENCE_SEED_ENTRIES[index];
		const existing = await prisma.experience.findUnique({
			where: { seedKey: seed.id },
			select: { id: true, links: true },
		});
		if (existing) {
			// 仅回填明确新增的 seed 链接（CQUPT），且旧行没有任何链接，避免覆盖后台已编辑内容
			if (
				seed.id === "campus-cqupt-hongyan-2024" &&
				asLinks(existing.links).length === 0 &&
				seed.links.length > 0
			) {
				await prisma.experience.update({
					where: { id: existing.id },
					data: { links: seed.links as unknown as Prisma.InputJsonValue },
				});
				linksUpdated = true;
			}
			continue;
		}
		const input = parseExperienceInput({
			category: seed.category,
			type: seed.type ?? null,
			company: seed.company,
			companyEn: seed.companyEn ?? "",
			companyLogo: seed.companyLogo ?? "",
			backgroundImage: seed.backgroundImage ?? "",
			coverImage: seed.coverImage ?? "",
			role: seed.role,
			roleEn: seed.roleEn ?? "",
			department: seed.department ?? "",
			departmentEn: seed.departmentEn ?? "",
			location: seed.location ?? "",
			locationEn: seed.locationEn ?? "",
			startDate: seed.startDate,
			endDate: seed.endDate ?? "",
			summary: seed.summary ?? "",
			summaryEn: seed.summaryEn ?? "",
			highlights: seed.highlights,
			highlightsEn: seed.highlightsEn ?? [],
			techStack: seed.techStack,
			relatedProjectIds: seed.relatedProjectIds,
			links: seed.links,
			visible: true,
		});
		await prisma.experience.create({
			data: {
				seedKey: seed.id,
				...experienceDbData(input),
				sortOrder: index,
			},
		});
		createdCount += 1;
	}
	if (createdCount > 0 || linksUpdated) await invalidateExperienceCache();
	return createdCount;
}
