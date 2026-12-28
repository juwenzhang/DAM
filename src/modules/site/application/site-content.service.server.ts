import {
	type Actor,
	actorDisplayName,
	assertPrimaryOwnerActor,
} from "@dam/contracts/auth/actor";
import type {
	AboutFaqItem,
	AboutLocalizedText,
	AboutSkillGroup,
	AboutSkillIcon,
	SiteAboutContent,
	SiteProfileData,
	TechLogo,
} from "@dam/contracts/site/site";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "@dam/server-kit/cache/redis.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import type { Prisma } from "@dam/server-kit/generated/prisma/client";
import { z } from "zod";
import { seedExperiencesFromDefaults } from "#/modules/experience/application/experience.service.server";
import { seedProjectsFromDefaults } from "#/modules/projects/application/project.service.server";
import { ABOUT_CONTENT_SEED } from "#/modules/site/seed/about.seed";
import { PROFILE } from "#/modules/site/seed/profile.seed";

const SITE_CACHE_VERSION = "v1";
const SITE_CACHE_TTL_SECONDS = 300;
const PROFILE_CACHE_KEY = `site:profile:${SITE_CACHE_VERSION}`;
const ABOUT_CACHE_KEY = `site:about:${SITE_CACHE_VERSION}`;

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

async function invalidateSiteContentCache(): Promise<void> {
	await Promise.all([
		deleteCacheKey(PROFILE_CACHE_KEY),
		deleteCacheKey(ABOUT_CACHE_KEY),
	]);
	try {
		const { clearGithubIdentityCache } = await import(
			"#/modules/github/application/github-identity.server"
		);
		clearGithubIdentityCache();
	} catch {
		// 清理 GitHub 身份缓存失败不影响主流程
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
	actor: Actor,
): Promise<SiteAboutContent> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可更新关于页");
	const about = parseAboutInput(data);
	const prisma = getPrisma();
	await prisma.siteProfile.upsert({
		where: { id: 1 },
		create: {
			id: 1,
			...profileDbData(PROFILE),
			aboutContent: about as unknown as Prisma.InputJsonValue,
			updatedBy: actorDisplayName(actor),
		},
		update: {
			aboutContent: about as unknown as Prisma.InputJsonValue,
			updatedBy: actorDisplayName(actor),
		},
	});
	await invalidateSiteContentCache();
	return about;
}

export async function resetSiteAbout(actor: Actor): Promise<SiteAboutContent> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可重置关于页");
	const prisma = getPrisma();
	await prisma.siteProfile.upsert({
		where: { id: 1 },
		create: {
			id: 1,
			...profileDbData(PROFILE),
			aboutContent: ABOUT_CONTENT_SEED as unknown as Prisma.InputJsonValue,
			updatedBy: actorDisplayName(actor),
		},
		update: {
			aboutContent: ABOUT_CONTENT_SEED as unknown as Prisma.InputJsonValue,
			updatedBy: actorDisplayName(actor),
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
	actor: Actor,
): Promise<SiteProfileData> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可更新个人信息");
	const profile = parseProfileInput(data);
	const prisma = getPrisma();
	await prisma.siteProfile.upsert({
		where: { id: 1 },
		create: {
			id: 1,
			...profileDbData(profile),
			updatedBy: actorDisplayName(actor),
		},
		update: {
			...profileDbData(profile),
			updatedBy: actorDisplayName(actor),
		},
	});
	await invalidateSiteContentCache();
	return profile;
}

/** 恢复默认个人信息（seed → PostgreSQL） */
export async function resetSiteProfile(actor: Actor): Promise<SiteProfileData> {
	assertPrimaryOwnerActor(actor, "仅站点主所有者可重置个人信息");
	const prisma = getPrisma();
	await prisma.siteProfile.upsert({
		where: { id: 1 },
		create: {
			id: 1,
			...profileDbData(PROFILE),
			updatedBy: actorDisplayName(actor),
		},
		update: {
			...profileDbData(PROFILE),
			updatedBy: actorDisplayName(actor),
		},
	});
	await invalidateSiteContentCache();
	return PROFILE;
}

/** 幂等初始化：表为空时写入当前静态 seed，不覆盖已有编辑数据 */
export async function seedSiteContentFromDefaults(): Promise<{
	profileCreated: boolean;
	projectsCreated: number;
	experiencesCreated: number;
}> {
	const prisma = getPrisma();
	let profileCreated = false;
	let profileChanged = false;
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
		profileChanged = true;
	} else if (!existingProfile.aboutContent) {
		await prisma.siteProfile.update({
			where: { id: 1 },
			data: {
				aboutContent: ABOUT_CONTENT_SEED as unknown as Prisma.InputJsonValue,
			},
		});
		profileChanged = true;
	}
	if (profileChanged) {
		await invalidateSiteContentCache();
	}

	const projectsCreated = await seedProjectsFromDefaults();
	const experiencesCreated = await seedExperiencesFromDefaults();
	return { profileCreated, projectsCreated, experiencesCreated };
}
