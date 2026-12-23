import { z } from "zod";
import {
	ABOUT_CONTENT_SEED,
	type AboutFaqItem,
	type AboutLocalizedText,
	type AboutSkillGroup,
	type AboutSkillIcon,
	type SiteAboutContent,
} from "#/data/about";
import { PROFILE, type SiteProfileData, type TechLogo } from "#/data/profile";
import {
	PROJECT_SEEDS,
	type ProjectSeed,
	type ProjectStar,
	type ProjectStatus,
} from "#/data/projects";
import {
	type Prisma,
	ProjectStatus as PrismaProjectStatus,
} from "#/generated/prisma/client";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "#/server/cache/redis.server";
import { getPrisma } from "#/server/db/prisma.server";

const SITE_CACHE_VERSION = "v1";
const SITE_CACHE_TTL_SECONDS = 300;
const PROFILE_CACHE_KEY = `site:profile:${SITE_CACHE_VERSION}`;
const ABOUT_CACHE_KEY = `site:about:${SITE_CACHE_VERSION}`;
const PROJECTS_CACHE_KEY = `site:projects:${SITE_CACHE_VERSION}`;
const ADMIN_PROJECTS_CACHE_KEY = `site:projects:admin:${SITE_CACHE_VERSION}`;

export interface ProjectAdminView {
	id: string;
	owner: string;
	repo: string;
	title: string;
	description: string;
	descriptionEn: string;
	coverImage: string;
	status: ProjectStatus;
	techStack: string[];
	techStackEn: string[];
	star: ProjectStar;
	featured: boolean;
	visible: boolean;
	sortOrder: number;
	createdAt: string;
	updatedAt: string;
}

function asStringArray(value: unknown): string[] {
	return Array.isArray(value)
		? value.filter((item): item is string => typeof item === "string")
		: [];
}

function asTechLogos(value: unknown): TechLogo[] {
	if (!Array.isArray(value)) return [];
	return value
		.map((item) => {
			if (!item || typeof item !== "object") return null;
			const record = item as { name?: unknown; slug?: unknown };
			if (typeof record.name !== "string" || typeof record.slug !== "string") {
				return null;
			}
			return { name: record.name, slug: record.slug };
		})
		.filter((item): item is TechLogo => item !== null);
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

function mapProfileRow(row: {
	name: string;
	handle: string;
	school: string;
	schoolEn: string;
	birthday: string;
	focus: string;
	focusEn: string;
	github: string;
	twitter: string;
	qq: string;
	wechat: string;
	juejin: string;
	emails: Prisma.JsonValue;
	techLogos: Prisma.JsonValue;
	techStack: Prisma.JsonValue;
}): SiteProfileData {
	return {
		name: row.name,
		handle: row.handle,
		school: row.school,
		schoolEn: row.schoolEn,
		birthday: row.birthday,
		focus: row.focus,
		focusEn: row.focusEn,
		github: row.github,
		twitter: row.twitter,
		qq: row.qq,
		wechat: row.wechat,
		juejin: row.juejin,
		emails: asStringArray(row.emails),
		techLogos: asTechLogos(row.techLogos),
		techStack: asStringArray(row.techStack),
	};
}

function mapProjectRow(row: {
	id: string;
	owner: string;
	repo: string;
	title: string | null;
	description: string | null;
	descriptionEn: string | null;
	coverImage: string | null;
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
		coverImage: row.coverImage ?? "",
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
		coverImage: view.coverImage || undefined,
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
		coverImage: seed.coverImage ?? "",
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

async function invalidateSiteContentCache(): Promise<void> {
	await Promise.all([
		deleteCacheKey(PROFILE_CACHE_KEY),
		deleteCacheKey(ABOUT_CACHE_KEY),
		deleteCacheKey(PROJECTS_CACHE_KEY),
		deleteCacheKey(ADMIN_PROJECTS_CACHE_KEY),
	]);
	try {
		const { clearProjectRepoCache } = await import(
			"#/features/projects/github-mcp/server"
		);
		clearProjectRepoCache();
	} catch {
		// 清理进程内缓存失败不影响主流程
	}
}

/** 读取站点个人信息：Redis → PostgreSQL → seed fallback */
export async function getSiteProfile(): Promise<SiteProfileData> {
	try {
		const cached = await cacheGetJson<SiteProfileData>(PROFILE_CACHE_KEY);
		if (cached && typeof cached.name === "string") return cached;
	} catch {
		// cache read failed, continue
	}
	try {
		const prisma = getPrisma();
		const row = await prisma.siteProfile.findUnique({ where: { id: 1 } });
		if (!row) return PROFILE;
		const profile = mapProfileRow(row);
		await cacheSetJson(PROFILE_CACHE_KEY, profile, SITE_CACHE_TTL_SECONDS);
		return profile;
	} catch (error) {
		console.warn(
			"[site] 读取个人信息失败，使用静态 seed：",
			error instanceof Error ? error.message : error,
		);
		return PROFILE;
	}
}

const optionalUrlSchema = z
	.string()
	.trim()
	.max(500)
	.refine(
		(value) => !value || /^https?:\/\//i.test(value),
		"URL 必须以 http:// 或 https:// 开头",
	);

const aboutLocalizedTextSchema = z.object({
	zh: z.string().trim().max(5000).optional().default(""),
	en: z.string().trim().max(5000).optional().default(""),
});

const aboutSkillIconSchema = z.enum(["layers", "server", "wrench", "sparkles"]);

const aboutInputSchema = z.object({
	sub: aboutLocalizedTextSchema,
	role: aboutLocalizedTextSchema,
	summary2: aboutLocalizedTextSchema,
	summary3: aboutLocalizedTextSchema,
	contactNote: aboutLocalizedTextSchema,
	reposValue: z.string().trim().max(50).optional().default(""),
	interests: z.array(aboutLocalizedTextSchema).max(30).optional().default([]),
	skillGroups: z
		.array(
			z.object({
				key: z.string().trim().min(1).max(80),
				icon: aboutSkillIconSchema.optional().default("layers"),
				title: aboutLocalizedTextSchema,
				itemsZh: z
					.array(z.string().trim().min(1).max(120))
					.max(100)
					.optional()
					.default([]),
				itemsEn: z
					.array(z.string().trim().min(1).max(120))
					.max(100)
					.optional()
					.default([]),
			}),
		)
		.max(12)
		.optional()
		.default([]),
	featuredProjects: z
		.array(z.string().trim().min(1).max(200))
		.max(100)
		.optional()
		.default([]),
	faq: z
		.array(
			z.object({
				question: aboutLocalizedTextSchema,
				answer: aboutLocalizedTextSchema,
			}),
		)
		.max(30)
		.optional()
		.default([]),
});

function normalizeAboutContent(value: unknown): SiteAboutContent {
	const parsed = aboutInputSchema.safeParse(value);
	if (!parsed.success) return ABOUT_CONTENT_SEED;
	const raw = parsed.data;
	const cleanLocalized = (item: AboutLocalizedText): AboutLocalizedText => ({
		zh: item.zh.trim(),
		en: item.en.trim(),
	});
	const interests = raw.interests
		.map(cleanLocalized)
		.filter((item) => item.zh || item.en);
	const skillGroups: AboutSkillGroup[] = raw.skillGroups
		.map((group) => ({
			key: group.key,
			icon: group.icon as AboutSkillIcon,
			title: cleanLocalized(group.title),
			itemsZh: Array.from(
				new Set(group.itemsZh.map((item) => item.trim()).filter(Boolean)),
			),
			itemsEn: Array.from(
				new Set(group.itemsEn.map((item) => item.trim()).filter(Boolean)),
			),
		}))
		.filter(
			(group) =>
				group.title.zh ||
				group.title.en ||
				group.itemsZh.length > 0 ||
				group.itemsEn.length > 0,
		);
	const faq: AboutFaqItem[] = raw.faq
		.map((item) => ({
			question: cleanLocalized(item.question),
			answer: cleanLocalized(item.answer),
		}))
		.filter((item) => item.question.zh || item.question.en);
	return {
		sub: cleanLocalized(raw.sub),
		role: cleanLocalized(raw.role),
		summary2: cleanLocalized(raw.summary2),
		summary3: cleanLocalized(raw.summary3),
		contactNote: cleanLocalized(raw.contactNote),
		reposValue: raw.reposValue.trim(),
		interests,
		skillGroups,
		featuredProjects: Array.from(
			new Set(raw.featuredProjects.map((key) => key.trim()).filter(Boolean)),
		),
		faq,
	};
}

function parseAboutInput(data: unknown): SiteAboutContent {
	const parsed = aboutInputSchema.safeParse(data);
	if (!parsed.success) {
		throw new Error(
			parsed.error.issues
				.map((issue) => issue.message)
				.filter(Boolean)
				.join("；") || "关于页内容校验失败",
		);
	}
	return normalizeAboutContent(parsed.data);
}

/** 读取关于页内容：Redis → PostgreSQL → seed fallback */
export async function getSiteAbout(): Promise<SiteAboutContent> {
	try {
		const cached = await cacheGetJson<SiteAboutContent>(ABOUT_CACHE_KEY);
		if (cached && typeof cached === "object") {
			return normalizeAboutContent(cached);
		}
	} catch {
		// ignore cache errors
	}
	try {
		const prisma = getPrisma();
		const row = await prisma.siteProfile.findUnique({
			where: { id: 1 },
			select: { aboutContent: true },
		});
		const about = row?.aboutContent
			? normalizeAboutContent(row.aboutContent)
			: ABOUT_CONTENT_SEED;
		await cacheSetJson(ABOUT_CACHE_KEY, about, SITE_CACHE_TTL_SECONDS);
		return about;
	} catch (error) {
		console.warn(
			"[site] 读取关于页内容失败，使用静态 seed：",
			error instanceof Error ? error.message : error,
		);
		return ABOUT_CONTENT_SEED;
	}
}

export async function updateSiteAbout(
	data: unknown,
	actor?: { login?: string | null },
): Promise<SiteAboutContent> {
	const about = parseAboutInput(data);
	const prisma = getPrisma();
	await prisma.siteProfile.upsert({
		where: { id: 1 },
		create: {
			id: 1,
			...profileDbData(PROFILE),
			aboutContent: about as unknown as Prisma.InputJsonValue,
			updatedBy: actor?.login ?? null,
		},
		update: {
			aboutContent: about as unknown as Prisma.InputJsonValue,
			updatedBy: actor?.login ?? null,
		},
	});
	await invalidateSiteContentCache();
	return about;
}

export async function resetSiteAbout(actor?: {
	login?: string | null;
}): Promise<SiteAboutContent> {
	const prisma = getPrisma();
	await prisma.siteProfile.upsert({
		where: { id: 1 },
		create: {
			id: 1,
			...profileDbData(PROFILE),
			aboutContent: ABOUT_CONTENT_SEED as unknown as Prisma.InputJsonValue,
			updatedBy: actor?.login ?? null,
		},
		update: {
			aboutContent: ABOUT_CONTENT_SEED as unknown as Prisma.InputJsonValue,
			updatedBy: actor?.login ?? null,
		},
	});
	await invalidateSiteContentCache();
	return ABOUT_CONTENT_SEED;
}

const profileInputSchema = z.object({
	name: z.string().trim().min(1, "姓名不能为空").max(100),
	handle: z.string().trim().min(1, "常用 ID 不能为空").max(100),
	school: z.string().trim().max(200).optional().default(""),
	schoolEn: z.string().trim().max(200).optional().default(""),
	birthday: z
		.string()
		.trim()
		.refine(
			(value) => !value || /^\d{4}-\d{2}-\d{2}$/.test(value),
			"生日格式应为 YYYY-MM-DD",
		)
		.optional()
		.default(""),
	focus: z.string().trim().max(200).optional().default(""),
	focusEn: z.string().trim().max(200).optional().default(""),
	github: optionalUrlSchema.optional().default(""),
	twitter: optionalUrlSchema.optional().default(""),
	qq: z.string().trim().max(64).optional().default(""),
	wechat: z.string().trim().max(64).optional().default(""),
	juejin: optionalUrlSchema.optional().default(""),
	emails: z
		.array(z.string().trim().email("邮箱格式不正确").max(200))
		.max(10, "最多配置 10 个邮箱")
		.optional()
		.default([]),
	techLogos: z
		.array(
			z.object({
				name: z.string().trim().min(1, "技术名称不能为空").max(60),
				slug: z
					.string()
					.trim()
					.regex(
						/^[a-z0-9-]+$/,
						"技术 logo slug 只能包含小写字母、数字和连字符",
					),
			}),
		)
		.max(50)
		.optional()
		.default([]),
	techStack: z
		.array(z.string().trim().min(1).max(60))
		.max(50)
		.optional()
		.default([]),
});

function parseProfileInput(data: unknown): SiteProfileData {
	const parsed = profileInputSchema.safeParse(data);
	if (!parsed.success) {
		throw new Error(
			parsed.error.issues
				.map((issue) => issue.message)
				.filter(Boolean)
				.join("；") || "个人信息校验失败",
		);
	}
	return parsed.data;
}

function profileDbData(profile: SiteProfileData) {
	return {
		name: profile.name,
		handle: profile.handle,
		school: profile.school,
		schoolEn: profile.schoolEn,
		birthday: profile.birthday,
		focus: profile.focus,
		focusEn: profile.focusEn,
		github: profile.github,
		twitter: profile.twitter,
		qq: profile.qq,
		wechat: profile.wechat,
		juejin: profile.juejin,
		emails: profile.emails as unknown as Prisma.InputJsonValue,
		techLogos: profile.techLogos as unknown as Prisma.InputJsonValue,
		techStack: profile.techStack as unknown as Prisma.InputJsonValue,
	};
}

export async function updateSiteProfile(
	data: unknown,
	actor?: { login?: string | null },
): Promise<SiteProfileData> {
	const profile = parseProfileInput(data);
	const prisma = getPrisma();
	await prisma.siteProfile.upsert({
		where: { id: 1 },
		create: {
			id: 1,
			...profileDbData(profile),
			updatedBy: actor?.login ?? null,
		},
		update: {
			...profileDbData(profile),
			updatedBy: actor?.login ?? null,
		},
	});
	await invalidateSiteContentCache();
	return profile;
}

/** 恢复默认个人信息（seed → PostgreSQL） */
export async function resetSiteProfile(actor?: {
	login?: string | null;
}): Promise<SiteProfileData> {
	const prisma = getPrisma();
	await prisma.siteProfile.upsert({
		where: { id: 1 },
		create: {
			id: 1,
			...profileDbData(PROFILE),
			updatedBy: actor?.login ?? null,
		},
		update: {
			...profileDbData(PROFILE),
			updatedBy: actor?.login ?? null,
		},
	});
	await invalidateSiteContentCache();
	return PROFILE;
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

/** 站长后台作品集列表（含隐藏项与排序信息） */
export async function getAdminProjects(): Promise<ProjectAdminView[]> {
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
			"#/features/media/imagekit.server"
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
		coverImage: input.coverImage || null,
		status: toDbStatus(input.status),
		techStack: input.techStack as unknown as Prisma.InputJsonValue,
		techStackEn: input.techStackEn as unknown as Prisma.InputJsonValue,
		star: input.star as unknown as Prisma.InputJsonValue,
		featured: input.featured,
		visible: input.visible,
	};
}

export async function createProject(data: unknown): Promise<ProjectAdminView> {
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
	await invalidateSiteContentCache();
	return mapProjectRow(row);
}

export async function updateProject(
	id: string,
	data: unknown,
): Promise<ProjectAdminView> {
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
	await invalidateSiteContentCache();
	return mapProjectRow(row);
}

export async function deleteProject(id: string): Promise<boolean> {
	const prisma = getPrisma();
	const deleted = await prisma.project.deleteMany({ where: { id } });
	if (deleted.count > 0) await invalidateSiteContentCache();
	return deleted.count > 0;
}

export async function reorderProjects(ids: string[]): Promise<boolean> {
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
	await invalidateSiteContentCache();
	return true;
}

/** 幂等初始化：表为空时写入当前静态 seed，不覆盖已有编辑数据 */
export async function seedSiteContentFromDefaults(): Promise<{
	profileCreated: boolean;
	projectsCreated: number;
}> {
	const prisma = getPrisma();
	let profileCreated = false;
	const existingProfile = await prisma.siteProfile.findUnique({
		where: { id: 1 },
		select: { id: true, aboutContent: true },
	});
	if (!existingProfile) {
		await prisma.siteProfile.create({
			data: {
				id: 1,
				...profileDbData(PROFILE),
				aboutContent: ABOUT_CONTENT_SEED as unknown as Prisma.InputJsonValue,
				updatedBy: "seed",
			},
		});
		profileCreated = true;
	} else if (!existingProfile.aboutContent) {
		await prisma.siteProfile.update({
			where: { id: 1 },
			data: {
				aboutContent: ABOUT_CONTENT_SEED as unknown as Prisma.InputJsonValue,
			},
		});
	}

	const existingProjects = await prisma.project.findMany({
		select: { owner: true, repo: true },
	});
	const existingKeys = new Set(
		existingProjects.map((item) => `${item.owner}/${item.repo}`),
	);
	let projectsCreated = 0;
	for (let index = 0; index < PROJECT_SEEDS.length; index += 1) {
		const seed = PROJECT_SEEDS[index];
		const key = `${seed.owner}/${seed.repo}`;
		if (existingKeys.has(key)) continue;
		const input = parseProjectInput({
			owner: seed.owner,
			repo: seed.repo,
			title: seed.title ?? "",
			description: seed.description ?? "",
			descriptionEn: seed.descriptionEn ?? "",
			coverImage: seed.coverImage ?? "",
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
	if (profileCreated || projectsCreated > 0) {
		await invalidateSiteContentCache();
	}
	return { profileCreated, projectsCreated };
}
