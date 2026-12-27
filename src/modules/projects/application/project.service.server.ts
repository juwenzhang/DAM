import { z } from "zod";
import {
	type Prisma,
	ProjectStatus as PrismaProjectStatus,
} from "#/generated/prisma/client";
import {
	type Actor,
	assertPrimaryOwnerActor,
} from "#/modules/auth/contracts/actor";
import type {
	ProjectAdminView,
	ProjectSeed,
	ProjectStar,
	ProjectStatus,
} from "#/modules/projects/contracts/project";
import { PROJECT_SEEDS } from "#/modules/projects/seed/projects.seed";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "#/server/cache/redis.server";
import { getPrisma } from "#/server/db/prisma.server";

export type { ProjectAdminView } from "#/modules/projects/contracts/project";

const SITE_CACHE_VERSION = "v1";
const SITE_CACHE_TTL_SECONDS = 300;
const PROJECTS_CACHE_KEY = `site:projects:${SITE_CACHE_VERSION}`;
const ADMIN_PROJECTS_CACHE_KEY = `site:projects:admin:${SITE_CACHE_VERSION}`;

function asStringArray(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function asProjectStar(value: unknown): ProjectStar {
	const record =
		value && typeof value === "object"
			? (value as Record<string, unknown>)
			: {};
	const read = (key: string) =>
		typeof record[key] === "string" ? (record[key] as string) : "";
	return {
		situation: read("situation"),
		task: read("task"),
		action: read("action"),
		result: read("result"),
	};
}

function mapDbStatus(status: PrismaProjectStatus): ProjectStatus {
	if (status === PrismaProjectStatus.MAINTAINING) return "maintaining";
	if (status === PrismaProjectStatus.ARCHIVED) return "archived";
	return "building";
}

function toDbStatus(status: ProjectStatus): PrismaProjectStatus {
	if (status === "maintaining") return PrismaProjectStatus.MAINTAINING;
	if (status === "archived") return PrismaProjectStatus.ARCHIVED;
	return PrismaProjectStatus.BUILDING;
}

function mapProjectRow(row: {
	id: string;
	owner: string;
	repo: string;
	title: string | null;
	description: string | null;
	descriptionEn: string | null;
	detailMarkdown: string | null;
	detailMarkdownEn: string | null;
	coverImage: string | null;
	startDate: string | null;
	endDate: string | null;
	status: PrismaProjectStatus;
	techStack: Prisma.JsonValue;
	techStackEn: Prisma.JsonValue;
	star: Prisma.JsonValue;
	featured: boolean;
	visible: boolean;
	sortOrder: number;
	createdAt: Date;
	updatedAt: Date;
}): ProjectAdminView {
	return {
		id: row.id,
		owner: row.owner,
		repo: row.repo,
		title: row.title ?? "",
		description: row.description ?? "",
		descriptionEn: row.descriptionEn ?? "",
		detailMarkdown: row.detailMarkdown ?? "",
		detailMarkdownEn: row.detailMarkdownEn ?? "",
		coverImage: row.coverImage ?? "",
		startDate: row.startDate ?? "",
		endDate: row.endDate ?? null,
		status: mapDbStatus(row.status),
		techStack: asStringArray(row.techStack),
		techStackEn: asStringArray(row.techStackEn),
		star: asProjectStar(row.star),
		featured: row.featured,
		visible: row.visible,
		sortOrder: row.sortOrder,
		createdAt: row.createdAt.toISOString(),
		updatedAt: row.updatedAt.toISOString(),
	};
}

function toProjectSeed(view: ProjectAdminView): ProjectSeed {
	return {
		owner: view.owner,
		repo: view.repo,
		title: view.title || undefined,
		description: view.description || undefined,
		descriptionEn: view.descriptionEn || undefined,
		detailMarkdown: view.detailMarkdown || undefined,
		detailMarkdownEn: view.detailMarkdownEn || undefined,
		coverImage: view.coverImage || undefined,
		startDate: view.startDate || undefined,
		endDate: view.endDate,
		status: view.status,
		techStack: view.techStack,
		techStackEn: view.techStackEn.length > 0 ? view.techStackEn : undefined,
		star: view.star,
		featured: view.featured,
	};
}

function seedAdminProjects(): ProjectAdminView[] {
	return PROJECT_SEEDS.map((seed, index) => ({
		id: `seed-${seed.owner}-${seed.repo}`,
		owner: seed.owner,
		repo: seed.repo,
		title: seed.title ?? "",
		description: seed.description ?? "",
		descriptionEn: seed.descriptionEn ?? "",
		detailMarkdown: seed.detailMarkdown ?? "",
		detailMarkdownEn: seed.detailMarkdownEn ?? "",
		coverImage: seed.coverImage ?? "",
		startDate: seed.startDate ?? "",
		endDate: seed.endDate ?? null,
		status: seed.status ?? "building",
		techStack: seed.techStack,
		techStackEn: seed.techStackEn ?? [],
		star: seed.star,
		featured: seed.featured !== false,
		visible: true,
		sortOrder: index,
		createdAt: new Date(0).toISOString(),
		updatedAt: new Date(0).toISOString(),
	}));
}

async function invalidateProjectCache(): Promise<void> {
	await Promise.all([
		deleteCacheKey(PROJECTS_CACHE_KEY),
		deleteCacheKey(ADMIN_PROJECTS_CACHE_KEY),
	]);
	try {
		const { clearProjectRepoCache } = await import(
			"#/modules/github/web/functions"
		);
		clearProjectRepoCache();
	} catch {
		// 清理进程内缓存失败不影响主流程
	}
}

async function fetchAdminProjects(): Promise<ProjectAdminView[]> {
	const prisma = getPrisma();
	const rows = await prisma.project.findMany({
		orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
	});
	return rows.map(mapProjectRow);
}

/** 公开作品集数据：Redis → PostgreSQL → seed fallback（仅 visible） */
export async function getPublicProjects(): Promise<ProjectSeed[]> {
	try {
		const cached = await cacheGetJson<ProjectSeed[]>(PROJECTS_CACHE_KEY);
		if (Array.isArray(cached)) return cached;
	} catch {
		// ignore cache errors
	}
	try {
		const all = await fetchAdminProjects();
		const projects = all.filter((item) => item.visible).map(toProjectSeed);
		await cacheSetJson(PROJECTS_CACHE_KEY, projects, SITE_CACHE_TTL_SECONDS);
		return projects;
	} catch (error) {
		console.warn(
			"[site] 读取作品集失败，使用静态 seed：",
			error instanceof Error ? error.message : error,
		);
		return PROJECT_SEEDS;
	}
}

/** 按 id 读取公开作品集项目；隐藏项或不存在返回 null */
export async function getPublicProjectById(
	id: string,
): Promise<ProjectSeed | null> {
	try {
		const all = await fetchAdminProjects();
		const found = all.find((item) => item.id === id && item.visible);
		return found ? toProjectSeed(found) : null;
	} catch (error) {
		console.warn(
			"[site] 读取作品集项目失败，回退静态 seed：",
			error instanceof Error ? error.message : error,
		);
		return (
			PROJECT_SEEDS.find((seed) => `seed-${seed.owner}-${seed.repo}` === id) ??
			null
		);
	}
}

/** 站长后台作品集列表（含隐藏项与排序信息） */
export async function getAdminProjects(
	actor: Actor,
): Promise<ProjectAdminView[]> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可查看作品集后台");
	try {
		const cached = await cacheGetJson<ProjectAdminView[]>(
			ADMIN_PROJECTS_CACHE_KEY,
		);
		if (Array.isArray(cached)) return cached;
	} catch {
		// ignore cache errors
	}
	try {
		const projects = await fetchAdminProjects();
		await cacheSetJson(
			ADMIN_PROJECTS_CACHE_KEY,
			projects,
			SITE_CACHE_TTL_SECONDS,
		);
		return projects;
	} catch (error) {
		console.warn(
			"[site] 读取后台作品集失败，使用静态 seed：",
			error instanceof Error ? error.message : error,
		);
		return seedAdminProjects();
	}
}

const projectStarSchema = z.object({
	situation: z.string().trim().max(2000).optional().default(""),
	task: z.string().trim().max(2000).optional().default(""),
	action: z.string().trim().max(2000).optional().default(""),
	result: z.string().trim().max(2000).optional().default(""),
});

const projectMonthSchema = z
	.string()
	.trim()
	.max(7)
	.refine(
		(value) => !value || /^\d{4}-(0[1-9]|1[0-2])$/.test(value),
		"时间格式必须为 YYYY-MM",
	);

const projectInputSchema = z.object({
	owner: z
		.string()
		.trim()
		.regex(
			/^[A-Za-z0-9][A-Za-z0-9-]{0,38}$/,
			"owner 只能包含字母、数字和连字符",
		),
	repo: z
		.string()
		.trim()
		.regex(
			/^[A-Za-z0-9._-]{1,100}$/,
			"repo 只能包含字母、数字、点、下划线和连字符",
		),
	title: z.string().trim().max(160).optional().default(""),
	description: z.string().trim().max(2000).optional().default(""),
	descriptionEn: z.string().trim().max(2000).optional().default(""),
	detailMarkdown: z.string().trim().max(50000).optional().default(""),
	detailMarkdownEn: z.string().trim().max(50000).optional().default(""),
	coverImage: z
		.string()
		.trim()
		.max(1000)
		.refine(
			(value) => !value || /^https?:\/\//i.test(value) || value.startsWith("/"),
			"封面地址必须是 http(s) URL 或以 / 开头的路径",
		)
		.optional()
		.default(""),
	startDate: projectMonthSchema.optional().default(""),
	endDate: projectMonthSchema.optional().default(""),
	status: z
		.enum(["building", "maintaining", "archived"])
		.optional()
		.default("building"),
	techStack: z
		.array(z.string().trim().min(1).max(60))
		.max(30)
		.optional()
		.default([]),
	techStackEn: z
		.array(z.string().trim().min(1).max(60))
		.max(30)
		.optional()
		.default([]),
	star: projectStarSchema.optional().default({
		situation: "",
		task: "",
		action: "",
		result: "",
	}),
	featured: z.boolean().optional().default(true),
	visible: z.boolean().optional().default(true),
});

type ProjectInput = z.infer<typeof projectInputSchema>;

function parseProjectInput(data: unknown): ProjectInput {
	const parsed = projectInputSchema.safeParse(data);
	if (!parsed.success) {
		throw new Error(
			parsed.error.issues
				.map((issue) => issue.message)
				.filter(Boolean)
				.join("；") || "作品集数据校验失败",
		);
	}
	return parsed.data;
}

function normalizeProjectCoverPath(value: string | null | undefined): string {
	if (!value) return "";
	const trimmed = value.trim();
	if (!trimmed) return "";
	if (/^https?:\/\//i.test(trimmed)) {
		try {
			const url = new URL(trimmed);
			if (!/(^|\.)imagekit\.io$/i.test(url.hostname)) return "";
			const pathname = decodeURIComponent(url.pathname).replace(/^\/+/, "");
			// ImageKit 完整 URL 形如 /<endpoint>/dam-...，落库路径不含 endpoint 前缀
			const damIndex = pathname.indexOf("dam-");
			return damIndex > 0 ? pathname.slice(damIndex) : pathname;
		} catch {
			return "";
		}
	}
	return trimmed.replace(/^\/+/, "");
}

/** 作品集封面被替换 / 清空时，清理旧的托管封面文件与 media_assets 记录 */
async function cleanupReplacedProjectCover(
	oldCoverValue: string | null | undefined,
	owner: string,
	repo: string,
): Promise<void> {
	const oldPath = normalizeProjectCoverPath(oldCoverValue);
	if (!oldPath.startsWith("dam-projects/covers/")) return;
	try {
		const prisma = getPrisma();
		const asset = await prisma.mediaAsset.findUnique({
			where: { path: oldPath },
		});
		if (
			!asset ||
			asset.ownerType !== "project" ||
			asset.ownerId !== `${owner}/${repo}`
		) {
			return;
		}
		const { deleteImageKitFiles } = await import(
			"#/modules/media/infrastructure/imagekit.server"
		);
		if (asset.fileId) await deleteImageKitFiles([asset.fileId]);
		await prisma.mediaAsset.deleteMany({ where: { path: oldPath } });
	} catch (error) {
		console.warn(
			"[site] 清理旧作品集封面失败（不影响更新结果）：",
			error instanceof Error ? error.message : error,
		);
	}
}

function projectDbData(input: ProjectInput) {
	return {
		owner: input.owner,
		repo: input.repo,
		title: input.title || null,
		description: input.description || null,
		descriptionEn: input.descriptionEn || null,
		detailMarkdown: input.detailMarkdown || null,
		detailMarkdownEn: input.detailMarkdownEn || null,
		coverImage: input.coverImage || null,
		startDate: input.startDate || null,
		endDate: input.endDate || null,
		status: toDbStatus(input.status),
		techStack: input.techStack as unknown as Prisma.InputJsonValue,
		techStackEn: input.techStackEn as unknown as Prisma.InputJsonValue,
		star: input.star as unknown as Prisma.InputJsonValue,
		featured: input.featured,
		visible: input.visible,
	};
}

export async function createProject(
	data: unknown,
	actor: Actor,
): Promise<ProjectAdminView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可创建作品集项目");
	const input = parseProjectInput(data);
	const prisma = getPrisma();
	const existing = await prisma.project.findUnique({
		where: { owner_repo: { owner: input.owner, repo: input.repo } },
		select: { id: true },
	});
	if (existing) {
		throw new Error(`项目已存在：${input.owner}/${input.repo}`);
	}
	const max = await prisma.project.aggregate({ _max: { sortOrder: true } });
	const row = await prisma.project.create({
		data: {
			...projectDbData(input),
			sortOrder: (max._max.sortOrder ?? -1) + 1,
		},
	});
	await invalidateProjectCache();
	return mapProjectRow(row);
}

export async function updateProject(
	id: string,
	data: unknown,
	actor: Actor,
): Promise<ProjectAdminView> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可更新作品集项目");
	const input = parseProjectInput(data);
	const prisma = getPrisma();
	const existing = await prisma.project.findUnique({ where: { id } });
	if (!existing) throw new Error("项目不存在");
	if (existing.owner !== input.owner || existing.repo !== input.repo) {
		const conflict = await prisma.project.findUnique({
			where: { owner_repo: { owner: input.owner, repo: input.repo } },
			select: { id: true },
		});
		if (conflict) {
			throw new Error(`项目已存在：${input.owner}/${input.repo}`);
		}
	}
	const row = await prisma.project.update({
		where: { id },
		data: projectDbData(input),
	});
	const oldCoverPath = normalizeProjectCoverPath(existing.coverImage);
	const newCoverPath = normalizeProjectCoverPath(input.coverImage);
	if (oldCoverPath && oldCoverPath !== newCoverPath) {
		await cleanupReplacedProjectCover(
			existing.coverImage,
			existing.owner,
			existing.repo,
		);
	}
	await invalidateProjectCache();
	return mapProjectRow(row);
}

export async function deleteProject(
	id: string,
	actor: Actor,
): Promise<boolean> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可删除作品集项目");
	const prisma = getPrisma();
	const deleted = await prisma.project.deleteMany({ where: { id } });
	if (deleted.count > 0) await invalidateProjectCache();
	return deleted.count > 0;
}

export async function reorderProjects(
	ids: string[],
	actor: Actor,
): Promise<boolean> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可调整作品集顺序");
	if (!Array.isArray(ids) || ids.length === 0) return false;
	const uniqueIds = Array.from(
		new Set(ids.filter((id) => typeof id === "string" && id)),
	);
	const prisma = getPrisma();
	await prisma.$transaction(
		uniqueIds.map((id, index) =>
			prisma.project.updateMany({
				where: { id },
				data: { sortOrder: index },
			}),
		),
	);
	await invalidateProjectCache();
	return true;
}

/** 幂等初始化：表为空时写入静态 Project seed，不覆盖已有编辑数据 */
export async function seedProjectsFromDefaults(): Promise<number> {
	const prisma = getPrisma();
	const existingProjects = await prisma.project.findMany({
		select: { id: true, owner: true, repo: true, startDate: true },
	});
	const existingByKey = new Map(
		existingProjects.map((item) => [`${item.owner}/${item.repo}`, item]),
	);
	let projectsCreated = 0;
	let datesUpdated = false;
	for (let index = 0; index < PROJECT_SEEDS.length; index += 1) {
		const seed = PROJECT_SEEDS[index];
		const key = `${seed.owner}/${seed.repo}`;
		const existing = existingByKey.get(key);
		if (existing) {
			// 只回填旧数据缺失的起止时间，不覆盖后台已编辑的内容
			if (!existing.startDate && seed.startDate) {
				await prisma.project.update({
					where: { id: existing.id },
					data: {
						startDate: seed.startDate,
						endDate: seed.endDate ?? null,
					},
				});
				datesUpdated = true;
			}
			continue;
		}
		const input = parseProjectInput({
			owner: seed.owner,
			repo: seed.repo,
			title: seed.title ?? "",
			description: seed.description ?? "",
			descriptionEn: seed.descriptionEn ?? "",
			detailMarkdown: seed.detailMarkdown ?? "",
			detailMarkdownEn: seed.detailMarkdownEn ?? "",
			coverImage: seed.coverImage ?? "",
			startDate: seed.startDate ?? "",
			endDate: seed.endDate ?? "",
			status: seed.status ?? "building",
			techStack: seed.techStack,
			techStackEn: seed.techStackEn ?? [],
			star: seed.star,
			featured: seed.featured !== false,
			visible: true,
		});
		await prisma.project.create({
			data: { ...projectDbData(input), sortOrder: index },
		});
		projectsCreated += 1;
	}
	if (projectsCreated > 0 || datesUpdated) {
		await invalidateProjectCache();
	}
	return projectsCreated;
}
