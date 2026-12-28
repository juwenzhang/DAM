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
	ExperienceCategory as PrismaExperienceCategory,
	ExperienceType as PrismaExperienceType,
} from "@dam/server-kit/generated/prisma/client";
import {
	createExperience,
	deleteExperience,
	getAdminExperiences,
	getPublicExperiences,
	reorderExperiences,
	seedExperiencesFromDefaults,
	updateExperience,
} from "#/modules/experience/application/experience.service.server";
import { EXPERIENCE_SEED_ENTRIES } from "#/modules/experience/seed/experience.seed";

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
	experience: {
		findMany: ReturnType<typeof rstest.fn>;
		findUnique: ReturnType<typeof rstest.fn>;
		create: ReturnType<typeof rstest.fn>;
		update: ReturnType<typeof rstest.fn>;
		updateMany: ReturnType<typeof rstest.fn>;
		deleteMany: ReturnType<typeof rstest.fn>;
		aggregate: ReturnType<typeof rstest.fn>;
	};
	$transaction: ReturnType<typeof rstest.fn>;
}

function createPrismaMock(): PrismaMock {
	const prisma: PrismaMock = {
		experience: {
			findMany: rstest.fn(),
			findUnique: rstest.fn(),
			create: rstest.fn(),
			update: rstest.fn(),
			updateMany: rstest.fn(),
			deleteMany: rstest.fn(),
			aggregate: rstest.fn(),
		},
		$transaction: rstest.fn(),
	};
	prisma.$transaction.mockImplementation((operations: unknown[]) =>
		Promise.all(operations),
	);
	return prisma;
}

function experienceRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "exp-1",
		seedKey: "seed-1",
		category: PrismaExperienceCategory.WORK,
		type: PrismaExperienceType.INTERNSHIP,
		company: "示例公司",
		companyEn: "Example Corp",
		companyLogo: "dam-experience-logos/example.svg",
		backgroundImage: "",
		coverImage: "",
		role: "开发实习生",
		roleEn: "Dev Intern",
		department: "研发部",
		departmentEn: "Engineering",
		location: "重庆",
		locationEn: "Chongqing",
		startDate: "2025-01",
		endDate: "2025-06",
		summary: "摘要",
		summaryEn: "Summary",
		highlights: ["亮点", 123],
		highlightsEn: ["Highlight"],
		techStack: ["TypeScript", null],
		relatedProjects: ["juwenzhang/DAM"],
		links: [
			{ label: "官网", labelEn: "Official Site", url: "https://example.com" },
			{ label: "", url: "https://invalid.example.com" },
			{ label: "No URL" },
			null,
		],
		visible: true,
		sortOrder: 0,
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		updatedAt: new Date("2026-01-02T00:00:00.000Z"),
		...overrides,
	};
}

function validInput(overrides: Record<string, unknown> = {}) {
	return {
		category: "work",
		type: "internship",
		company: "腾讯",
		companyEn: "Tencent",
		companyLogo: "",
		role: "全栈开发实习生",
		roleEn: "Full-stack Intern",
		department: "",
		location: "",
		startDate: "2026-02",
		endDate: "2026-09",
		summary: "摘要",
		highlights: ["亮点"],
		techStack: ["TypeScript"],
		relatedProjectIds: [],
		links: [
			{
				label: "官网",
				labelEn: "Official Site",
				url: "https://www.tencent.com/",
			},
		],
		visible: true,
		...overrides,
	};
}

describe("experience service", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		cacheGetJsonMock.mockResolvedValue(null);
		cacheSetJsonMock.mockResolvedValue(undefined);
		deleteCacheKeyMock.mockResolvedValue(undefined);
		rstest.spyOn(console, "warn").mockImplementation(() => {});
	});

	describe("reads", () => {
		test("getPublicExperiences returns cached entries without querying the database", async () => {
			const cached = [experienceRow()] as never;
			cacheGetJsonMock.mockResolvedValue(cached);
			await expect(getPublicExperiences()).resolves.toBe(cached);
			expect(prisma.experience.findMany).not.toHaveBeenCalled();
		});

		test("getPublicExperiences maps rows, filters invalid fields and writes cache", async () => {
			prisma.experience.findMany.mockResolvedValue([
				experienceRow(),
				experienceRow({
					id: "exp-2",
					category: PrismaExperienceCategory.CAMPUS,
					type: null,
					company: "重庆邮电大学",
					backgroundImage: "https://example.com/bg.webp",
					coverImage: "https://example.com/cover.webp",
					links: [],
				}),
			]);

			const result = await getPublicExperiences();
			expect(result).toHaveLength(2);
			expect(result[0]).toMatchObject({
				id: "exp-1",
				category: "work",
				type: "internship",
				company: "示例公司",
				companyEn: "Example Corp",
				backgroundImage: undefined,
				coverImage: undefined,
				highlights: ["亮点"],
				techStack: ["TypeScript"],
				relatedProjectIds: ["juwenzhang/DAM"],
				links: [
					{
						label: "官网",
						labelEn: "Official Site",
						url: "https://example.com",
					},
				],
			});
			expect(result[1]).toMatchObject({
				id: "exp-2",
				category: "campus",
				type: undefined,
				backgroundImage: "https://example.com/bg.webp",
				coverImage: "https://example.com/cover.webp",
				links: [],
			});
			expect(cacheSetJsonMock).toHaveBeenCalledWith(
				"site:experience:v1",
				result,
				300,
			);
		});

		test("getPublicExperiences falls back to seed entries when the database fails", async () => {
			prisma.experience.findMany.mockRejectedValue(new Error("db down"));
			await expect(getPublicExperiences()).resolves.toBe(
				EXPERIENCE_SEED_ENTRIES,
			);
		});

		test("getAdminExperiences enforces primary owner and maps admin fields", async () => {
			await expect(getAdminExperiences(promotedOwner)).rejects.toBeInstanceOf(
				ActorForbiddenError,
			);
			expect(prisma.experience.findMany).not.toHaveBeenCalled();

			prisma.experience.findMany.mockResolvedValue([experienceRow()]);
			const result = await getAdminExperiences(primaryOwner);
			expect(result[0]).toMatchObject({
				id: "exp-1",
				visible: true,
				sortOrder: 0,
				createdAt: "2026-01-01T00:00:00.000Z",
				updatedAt: "2026-01-02T00:00:00.000Z",
			});
		});

		test("getAdminExperiences returns seed fallback views on database error", async () => {
			prisma.experience.findMany.mockRejectedValue(new Error("db down"));
			const result = await getAdminExperiences(primaryOwner);
			expect(result).toHaveLength(EXPERIENCE_SEED_ENTRIES.length);
			expect(result[0]).toMatchObject({
				visible: true,
				sortOrder: 0,
			});
		});
	});

	describe("writes", () => {
		test("createExperience enforces permissions and validates input", async () => {
			await expect(
				createExperience(validInput(), promotedOwner),
			).rejects.toBeInstanceOf(ActorForbiddenError);

			await expect(
				createExperience(validInput({ startDate: "2026-13" }), primaryOwner),
			).rejects.toThrow("开始时间格式必须为 YYYY-MM");

			await expect(
				createExperience(
					validInput({ links: [{ label: "官网", url: "ftp://example.com" }] }),
					primaryOwner,
				),
			).rejects.toThrow("链接 URL 必须以 http:// 或 https:// 开头");
			expect(prisma.experience.create).not.toHaveBeenCalled();
		});

		test("createExperience writes mapped enums, computes sortOrder and invalidates cache", async () => {
			prisma.experience.aggregate.mockResolvedValue({
				_max: { sortOrder: 4 },
			});
			prisma.experience.create.mockResolvedValue(experienceRow());

			const result = await createExperience(validInput(), primaryOwner);
			expect(result.id).toBe("exp-1");
			expect(prisma.experience.create).toHaveBeenCalledWith({
				data: expect.objectContaining({
					category: PrismaExperienceCategory.WORK,
					type: PrismaExperienceType.INTERNSHIP,
					company: "腾讯",
					sortOrder: 5,
					links: [
						{
							label: "官网",
							labelEn: "Official Site",
							url: "https://www.tencent.com/",
						},
					],
				}),
			});
			expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:experience:v1");
			expect(deleteCacheKeyMock).toHaveBeenCalledWith(
				"site:experience:admin:v1",
			);
		});

		test("updateExperience handles missing rows and updates existing entries", async () => {
			prisma.experience.findUnique.mockResolvedValueOnce(null);
			await expect(
				updateExperience("missing", validInput(), primaryOwner),
			).rejects.toThrow("经历不存在");

			prisma.experience.findUnique.mockResolvedValueOnce(experienceRow());
			prisma.experience.update.mockResolvedValue(experienceRow());
			await expect(
				updateExperience("exp-1", validInput(), primaryOwner),
			).resolves.toMatchObject({ id: "exp-1" });
			expect(prisma.experience.update).toHaveBeenCalledWith({
				where: { id: "exp-1" },
				data: expect.objectContaining({
					category: PrismaExperienceCategory.WORK,
					type: PrismaExperienceType.INTERNSHIP,
				}),
			});
		});

		test("deleteExperience invalidates cache only when a row was removed", async () => {
			prisma.experience.deleteMany.mockResolvedValueOnce({ count: 0 });
			await expect(deleteExperience("missing", primaryOwner)).resolves.toBe(
				false,
			);
			expect(deleteCacheKeyMock).not.toHaveBeenCalled();

			prisma.experience.deleteMany.mockResolvedValueOnce({ count: 1 });
			await expect(deleteExperience("exp-1", primaryOwner)).resolves.toBe(true);
			expect(deleteCacheKeyMock).toHaveBeenCalled();
		});

		test("reorderExperiences deduplicates ids and updates sortOrder", async () => {
			await expect(
				reorderExperiences(["a", "a", "", "b"], primaryOwner),
			).resolves.toBe(true);
			expect(prisma.experience.updateMany).toHaveBeenCalledWith({
				where: { id: "a" },
				data: { sortOrder: 0 },
			});
			expect(prisma.experience.updateMany).toHaveBeenCalledWith({
				where: { id: "b" },
				data: { sortOrder: 1 },
			});
			expect(prisma.$transaction).toHaveBeenCalledTimes(1);

			await expect(reorderExperiences([], primaryOwner)).resolves.toBe(false);
			await expect(
				reorderExperiences(["a"], promotedOwner),
			).rejects.toBeInstanceOf(ActorForbiddenError);
		});
	});

	describe("seedExperiencesFromDefaults", () => {
		test("creates all missing seed entries in order", async () => {
			prisma.experience.findUnique.mockResolvedValue(null);
			prisma.experience.create.mockImplementation(
				({ data }: { data: Record<string, unknown> }) =>
					Promise.resolve(experienceRow({ id: data.seedKey })),
			);

			const created = await seedExperiencesFromDefaults();
			expect(created).toBe(EXPERIENCE_SEED_ENTRIES.length);
			expect(prisma.experience.create).toHaveBeenCalledTimes(
				EXPERIENCE_SEED_ENTRIES.length,
			);
			expect(prisma.experience.create).toHaveBeenCalledWith({
				data: expect.objectContaining({
					seedKey: "intern-2026-tencent",
					sortOrder: 0,
					category: PrismaExperienceCategory.WORK,
					type: PrismaExperienceType.INTERNSHIP,
				}),
			});
			expect(deleteCacheKeyMock).toHaveBeenCalled();
		});

		test("backfills only the CQUPT seed link when an existing row has no links", async () => {
			const existing: Record<string, { id: string; links: unknown }> = {};
			for (const seed of EXPERIENCE_SEED_ENTRIES) {
				existing[seed.id] = { id: `db-${seed.id}`, links: [] };
			}
			existing["intern-2026-tencent"] = {
				id: "db-tencent",
				links: [{ label: "Custom", url: "https://custom.example.com" }],
			};
			prisma.experience.findUnique.mockImplementation(
				({ where }: { where: { seedKey: string } }) =>
					Promise.resolve(existing[where.seedKey] ?? null),
			);
			prisma.experience.update.mockResolvedValue(experienceRow());

			const created = await seedExperiencesFromDefaults();
			expect(created).toBe(0);
			expect(prisma.experience.create).not.toHaveBeenCalled();
			expect(prisma.experience.update).toHaveBeenCalledTimes(1);
			expect(prisma.experience.update).toHaveBeenCalledWith({
				where: { id: "db-campus-cqupt-hongyan-2024" },
				data: {
					links: [{ label: "Cqupt", url: "https://www.cqupt.edu.cn/" }],
				},
			});
			expect(deleteCacheKeyMock).toHaveBeenCalled();
		});

		test("does not overwrite existing edited links", async () => {
			const existing: Record<string, { id: string; links: unknown }> = {};
			for (const seed of EXPERIENCE_SEED_ENTRIES) {
				existing[seed.id] = {
					id: `db-${seed.id}`,
					links: [{ label: "Edited", url: "https://edited.example.com" }],
				};
			}
			prisma.experience.findUnique.mockImplementation(
				({ where }: { where: { seedKey: string } }) =>
					Promise.resolve(existing[where.seedKey] ?? null),
			);

			const created = await seedExperiencesFromDefaults();
			expect(created).toBe(0);
			expect(prisma.experience.update).not.toHaveBeenCalled();
			expect(prisma.experience.create).not.toHaveBeenCalled();
			expect(deleteCacheKeyMock).not.toHaveBeenCalled();
		});
	});
});
