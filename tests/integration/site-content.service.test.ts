import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/cache/redis.server", () => ({
	cacheGetJson: rstest.fn(),
	cacheSetJson: rstest.fn(),
	deleteCacheKey: rstest.fn(),
}));

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { type Actor, ActorForbiddenError } from "@dam/contracts/auth/actor";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "@dam/server-kit/cache/redis.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import {
	getSiteAbout,
	getSiteProfile,
	resetSiteAbout,
	resetSiteProfile,
	updateSiteAbout,
	updateSiteProfile,
} from "#/modules/site/application/site-content.service.server";
import { ABOUT_CONTENT_SEED } from "#/modules/site/seed/about.seed";
import { PROFILE } from "#/modules/site/seed/profile.seed";

const cacheGetJsonMock = rstest.mocked(cacheGetJson);
const cacheSetJsonMock = rstest.mocked(cacheSetJson);
const deleteCacheKeyMock = rstest.mocked(deleteCacheKey);
const getPrismaMock = rstest.mocked(getPrisma);

const primaryOwner: Actor = {
	kind: "viewer",
	userId: "owner-1",
	login: "luhanxin",
	name: "luhanxin",
	isOwner: true,
	isPrimaryOwner: true,
	permissions: [],
};

const promotedOwner: Actor = {
	...primaryOwner,
	userId: "owner-2",
	login: "other-owner",
	isPrimaryOwner: false,
};

interface PrismaMock {
	siteProfile: {
		findUnique: ReturnType<typeof rstest.fn>;
		upsert: ReturnType<typeof rstest.fn>;
		create: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
	};
}

function createPrismaMock(): PrismaMock {
	return {
		siteProfile: {
			findUnique: rstest.fn(),
			upsert: rstest.fn(),
			create: rstest.fn(),
			update: rstest.fn(),
		},
	};
}

function profileRow(overrides: Record<string, unknown> = {}) {
	return {
		id: 1,
		...PROFILE,
		emails: PROFILE.emails,
		techLogos: PROFILE.techLogos,
		techStack: PROFILE.techStack,
		aboutContent: ABOUT_CONTENT_SEED,
		updatedBy: "seed",
		createdAt: new Date(0),
		updatedAt: new Date(0),
		...overrides,
	};
}

describe("site content service", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		cacheGetJsonMock.mockResolvedValue(null);
		cacheSetJsonMock.mockResolvedValue(undefined);
		deleteCacheKeyMock.mockResolvedValue(undefined);
		rstest.spyOn(console, "warn").mockImplementation(() => {});
	});

	describe("getSiteProfile", () => {
		test("returns normalized cached profile without touching the database", async () => {
			cacheGetJsonMock.mockResolvedValue({
				...PROFILE,
				name: "Cached User",
			});

			const profile = await getSiteProfile();
			expect(profile.name).toBe("Cached User");
			expect(prisma.siteProfile.findUnique).not.toHaveBeenCalled();
		});

		test("reads and maps the PostgreSQL row, then writes cache", async () => {
			prisma.siteProfile.findUnique.mockResolvedValue(
				profileRow({
					name: "DB User",
					emails: ["ok@example.com", 123],
					techLogos: [
						{ name: "React", slug: "react" },
						{ name: "Broken" },
						null,
					],
					techStack: ["TypeScript", false],
				}),
			);

			const profile = await getSiteProfile();
			expect(profile.name).toBe("DB User");
			expect(profile.emails).toEqual(["ok@example.com"]);
			expect(profile.techLogos).toEqual([{ name: "React", slug: "react" }]);
			expect(profile.techStack).toEqual(["TypeScript"]);
			expect(cacheSetJsonMock).toHaveBeenCalledWith(
				"site:profile:v1",
				profile,
				300,
			);
		});

		test("returns static seed when row is absent or database fails", async () => {
			prisma.siteProfile.findUnique.mockResolvedValueOnce(null);
			await expect(getSiteProfile()).resolves.toBe(PROFILE);
			expect(cacheSetJsonMock).not.toHaveBeenCalled();

			prisma.siteProfile.findUnique.mockRejectedValueOnce(
				new Error("database offline"),
			);
			await expect(getSiteProfile()).resolves.toBe(PROFILE);
		});
	});

	describe("getSiteAbout", () => {
		test("normalizes cached about content", async () => {
			cacheGetJsonMock.mockResolvedValue({
				...ABOUT_CONTENT_SEED,
				sub: { zh: "  你好  ", en: "  hello  " },
				role: { zh: " 角色 " },
				featuredProjects: ["juwenzhang/DAM", " juwenzhang/DAM "],
				skillGroups: [
					{
						key: "frontend",
						icon: "layers",
						title: { zh: " 前端 ", en: "Frontend" },
						itemsZh: ["React", " React "],
					},
				],
				faq: [
					{
						question: { zh: " 问题 " },
						answer: { zh: " 回答 " },
					},
					{ question: {}, answer: {} },
				],
			});

			const about = await getSiteAbout();
			expect(about.sub).toEqual({ zh: "你好", en: "hello" });
			expect(about.featuredProjects).toEqual(["juwenzhang/DAM"]);
			expect(about.skillGroups[0]).toMatchObject({
				key: "frontend",
				icon: "layers",
				title: { zh: "前端", en: "Frontend" },
				itemsZh: ["React"],
				itemsEn: [],
			});
			expect(about.faq).toEqual([
				{ question: { zh: "问题", en: "" }, answer: { zh: "回答", en: "" } },
			]);
			expect(prisma.siteProfile.findUnique).not.toHaveBeenCalled();
		});

		test("falls back to seed when cached data fails validation", async () => {
			cacheGetJsonMock.mockResolvedValue({
				skillGroups: [{ key: "bad", icon: "not-an-icon" }],
			});
			await expect(getSiteAbout()).resolves.toBe(ABOUT_CONTENT_SEED);
		});

		test("reads database about content and falls back on empty/error", async () => {
			prisma.siteProfile.findUnique.mockResolvedValueOnce({
				aboutContent: {
					...ABOUT_CONTENT_SEED,
					role: { zh: "数据库角色", en: "DB Role" },
				},
			});
			const about = await getSiteAbout();
			expect(about.role.zh).toBe("数据库角色");
			expect(cacheSetJsonMock).toHaveBeenCalledWith(
				"site:about:v1",
				about,
				300,
			);

			prisma.siteProfile.findUnique.mockResolvedValueOnce({
				aboutContent: null,
			});
			await expect(getSiteAbout()).resolves.toBe(ABOUT_CONTENT_SEED);

			prisma.siteProfile.findUnique.mockRejectedValueOnce(
				new Error("database offline"),
			);
			await expect(getSiteAbout()).resolves.toBe(ABOUT_CONTENT_SEED);
		});
	});

	describe("write permissions and validation", () => {
		test("rejects non-primary owners before touching the database", async () => {
			await expect(
				updateSiteProfile({ ...PROFILE }, promotedOwner),
			).rejects.toBeInstanceOf(ActorForbiddenError);
			await expect(updateSiteAbout({}, promotedOwner)).rejects.toThrow(
				"仅站点主所有者可更新关于页",
			);
			expect(prisma.siteProfile.upsert).not.toHaveBeenCalled();
		});

		test("validates profile payloads", async () => {
			await expect(
				updateSiteProfile(
					{
						...PROFILE,
						name: "  ",
					},
					primaryOwner,
				),
			).rejects.toThrow("姓名不能为空");

			await expect(
				updateSiteProfile(
					{
						...PROFILE,
						emails: ["not-an-email"],
					},
					primaryOwner,
				),
			).rejects.toThrow("邮箱格式不正确");
			expect(prisma.siteProfile.upsert).not.toHaveBeenCalled();
		});

		test("updates profile, writes audit fields and invalidates site caches", async () => {
			prisma.siteProfile.upsert.mockResolvedValue(profileRow());
			const updated = await updateSiteProfile(
				{
					name: "  新名字  ",
					handle: " new-handle ",
					github: "https://github.com/new-handle",
					emails: ["new@example.com"],
					techLogos: [{ name: "React", slug: "react" }],
					techStack: ["React"],
				},
				primaryOwner,
			);

			expect(updated.name).toBe("新名字");
			expect(updated.handle).toBe("new-handle");
			expect(updated.school).toBe("");
			expect(prisma.siteProfile.upsert).toHaveBeenCalledWith(
				expect.objectContaining({
					where: { id: 1 },
					update: expect.objectContaining({
						name: "新名字",
						updatedBy: "luhanxin",
					}),
				}),
			);
			expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:profile:v1");
			expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:about:v1");
		});

		test("updates about content with normalized values", async () => {
			prisma.siteProfile.upsert.mockResolvedValue(profileRow());
			const updated = await updateSiteAbout(
				{
					...ABOUT_CONTENT_SEED,
					sub: { zh: "  副标题  ", en: "Subtitle" },
					role: { zh: "", en: "" },
					summary2: { zh: "", en: "" },
					summary3: { zh: "", en: "" },
					contactNote: { zh: "", en: "" },
					featuredProjects: ["juwenzhang/DAM", "juwenzhang/DAM"],
					interests: [],
					faq: [],
					skillGroups: [
						{
							key: "frontend",
							icon: "layers",
							title: { zh: "前端", en: "Frontend" },
							itemsZh: ["React"],
						},
					],
				},
				primaryOwner,
			);

			expect(updated.sub).toEqual({ zh: "副标题", en: "Subtitle" });
			expect(updated.featuredProjects).toEqual(["juwenzhang/DAM"]);
			expect(updated.role).toEqual({ zh: "", en: "" });
			expect(prisma.siteProfile.upsert).toHaveBeenCalledWith(
				expect.objectContaining({
					update: expect.objectContaining({
						updatedBy: "luhanxin",
					}),
				}),
			);
			expect(deleteCacheKeyMock).toHaveBeenCalled();
		});

		test("resets profile and about content to seed defaults", async () => {
			prisma.siteProfile.upsert.mockResolvedValue(profileRow());
			await expect(resetSiteProfile(primaryOwner)).resolves.toBe(PROFILE);
			await expect(resetSiteAbout(primaryOwner)).resolves.toBe(
				ABOUT_CONTENT_SEED,
			);
			expect(prisma.siteProfile.upsert).toHaveBeenCalledTimes(2);
		});
	});
});
