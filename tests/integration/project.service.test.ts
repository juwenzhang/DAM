import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("@dam/server-kit/cache/redis.server", () => ({
	cacheGetJson: rstest.fn(),
	cacheSetJson: rstest.fn(),
	deleteCacheKey: rstest.fn(),
}));

rstest.mock("@dam/server-kit/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

rstest.mock("#/modules/github/web/functions", () => ({
	clearProjectRepoCache: rstest.fn(),
}));

import { type Actor, ActorForbiddenError } from "@dam/contracts/auth/actor";
import {
	cacheGetJson,
	cacheSetJson,
	deleteCacheKey,
} from "@dam/server-kit/cache/redis.server";
import { getPrisma } from "@dam/server-kit/db/prisma.server";
import { ProjectStatus as PrismaProjectStatus } from "@dam/server-kit/generated/prisma/client";
import {
	createProject,
	deleteProject,
	getAdminProjects,
	getPublicProjects,
	reorderProjects,
	seedProjectsFromDefaults,
	updateProject,
} from "#/modules/projects/application/project.service.server";
import { PROJECT_SEEDS } from "#/modules/projects/seed/projects.seed";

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
	project: {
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
		project: {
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

function projectRow(overrides: Record<string, unknown> = {}) {
	return {
		id: "proj-1",
		owner: "juwenzhang",
		repo: "DAM",
		title: "DAM · Personal Dev Hub",
		description: "个人数字枢纽",
		descriptionEn: "Personal dev hub",
		detailMarkdown: "## 项目详情\n\n中文详情",
		detailMarkdownEn: "## Detail\n\nEnglish detail",
		coverImage: "https://ik.imagekit.io/demo/dam.webp",
		startDate: "2026-12",
		endDate: null,
		status: PrismaProjectStatus.MAINTAINING,
		techStack: ["React", 123],
		techStackEn: ["React"],
		star: { situation: "S", task: "T", action: "A", result: "R" },
		featured: true,
		visible: true,
		sortOrder: 0,
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
		updatedAt: new Date("2026-01-02T00:00:00.000Z"),
		...overrides,
	};
}

function validProjectInput(overrides: Record<string, unknown> = {}) {
	return {
		owner: "juwenzhang",
		repo: "new-project",
		title: "New Project",
		description: "描述",
		descriptionEn: "Description",
		detailMarkdown: "## 详情",
		detailMarkdownEn: "## Details",
		coverImage: "",
		startDate: "2026-01",
		endDate: "2026-02",
		status: "building",
		techStack: ["TypeScript"],
		techStackEn: ["TypeScript"],
		star: {
			situation: "S",
			task: "T",
			action: "A",
			result: "R",
		},
		featured: true,
		visible: true,
		...overrides,
	};
}

describe("project service", () => {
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
		test("getPublicProjects returns cached data without querying PostgreSQL", async () => {
			const cached = [PROJECT_SEEDS[0]] as never;
			cacheGetJsonMock.mockResolvedValue(cached);
			await expect(getPublicProjects()).resolves.toBe(cached);
			expect(prisma.project.findMany).not.toHaveBeenCalled();
		});

		test("getPublicProjects filters hidden rows and maps bilingual detail fields", async () => {
			prisma.project.findMany.mockResolvedValue([
				projectRow(),
				projectRow({
					id: "proj-hidden",
					owner: "lhx-space",
					repo: "hidden",
					visible: false,
					status: PrismaProjectStatus.ARCHIVED,
				}),
			]);

			const projects = await getPublicProjects();
			expect(projects).toHaveLength(1);
			expect(projects[0]).toMatchObject({
				owner: "juwenzhang",
				repo: "DAM",
				title: "DAM · Personal Dev Hub",
				detailMarkdown: "## 项目详情\n\n中文详情",
				detailMarkdownEn: "## Detail\n\nEnglish detail",
				status: "maintaining",
				techStack: ["React"],
				techStackEn: ["React"],
				startDate: "2026-12",
				endDate: null,
			});
			expect(cacheSetJsonMock).toHaveBeenCalledWith(
				"site:projects:v1",
				projects,
				300,
			);
		});

		test("getPublicProjects falls back to seeds on database error", async () => {
			prisma.project.findMany.mockRejectedValue(new Error("db down"));
			await expect(getPublicProjects()).resolves.toBe(PROJECT_SEEDS);
		});

		test("getAdminProjects enforces primary owner and returns hidden items", async () => {
			await expect(getAdminProjects(promotedOwner)).rejects.toBeInstanceOf(
				ActorForbiddenError,
			);

			prisma.project.findMany.mockResolvedValue([
				projectRow({ visible: false, sortOrder: 3 }),
			]);
			const projects = await getAdminProjects(primaryOwner);
			expect(projects[0]).toMatchObject({
				id: "proj-1",
				visible: false,
				sortOrder: 3,
				detailMarkdown: "## 项目详情\n\n中文详情",
				createdAt: "2026-01-01T00:00:00.000Z",
				updatedAt: "2026-01-02T00:00:00.000Z",
			});
		});
	});

	describe("writes", () => {
		test("createProject enforces permissions, validation and duplicate checks", async () => {
			await expect(
				createProject(validProjectInput(), promotedOwner),
			).rejects.toBeInstanceOf(ActorForbiddenError);

			await expect(
				createProject(validProjectInput({ owner: "bad owner" }), primaryOwner),
			).rejects.toThrow("owner 只能包含字母、数字和连字符");

			await expect(
				createProject(
					validProjectInput({ coverImage: "javascript:alert(1)" }),
					primaryOwner,
				),
			).rejects.toThrow("封面地址必须是 http(s) URL 或以 / 开头的路径");

			prisma.project.findUnique.mockResolvedValue({ id: "existing" });
			await expect(
				createProject(validProjectInput(), primaryOwner),
			).rejects.toThrow("项目已存在：juwenzhang/new-project");
			expect(prisma.project.create).not.toHaveBeenCalled();
		});

		test("createProject persists bilingual detail markdown and sorts at the end", async () => {
			prisma.project.findUnique.mockResolvedValue(null);
			prisma.project.aggregate.mockResolvedValue({
				_max: { sortOrder: 2 },
			});
			prisma.project.create.mockResolvedValue(
				projectRow({ repo: "new-project" }),
			);

			const created = await createProject(validProjectInput(), primaryOwner);
			expect(created.repo).toBe("new-project");
			expect(prisma.project.create).toHaveBeenCalledWith({
				data: expect.objectContaining({
					detailMarkdown: "## 详情",
					detailMarkdownEn: "## Details",
					status: PrismaProjectStatus.BUILDING,
					sortOrder: 3,
				}),
			});
			expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:projects:v1");
			expect(deleteCacheKeyMock).toHaveBeenCalledWith("site:projects:admin:v1");
		});

		test("updateProject handles missing rows and duplicate rename targets", async () => {
			prisma.project.findUnique.mockResolvedValueOnce(null);
			await expect(
				updateProject("missing", validProjectInput(), primaryOwner),
			).rejects.toThrow("项目不存在");

			prisma.project.findUnique
				.mockResolvedValueOnce(projectRow())
				.mockResolvedValueOnce({ id: "conflict" });
			await expect(
				updateProject(
					"proj-1",
					validProjectInput({ repo: "conflict-repo" }),
					primaryOwner,
				),
			).rejects.toThrow("项目已存在：juwenzhang/conflict-repo");
		});

		test("updateProject saves updated detail fields", async () => {
			prisma.project.findUnique
				.mockResolvedValueOnce(projectRow())
				.mockResolvedValueOnce(null);
			prisma.project.update.mockResolvedValue(
				projectRow({
					detailMarkdown: "## 新详情",
					detailMarkdownEn: "## New detail",
				}),
			);

			const updated = await updateProject(
				"proj-1",
				validProjectInput({
					detailMarkdown: "## 新详情",
					detailMarkdownEn: "## New detail",
				}),
				primaryOwner,
			);
			expect(updated.detailMarkdown).toBe("## 新详情");
			expect(updated.detailMarkdownEn).toBe("## New detail");
			expect(deleteCacheKeyMock).toHaveBeenCalled();
		});

		test("deleteProject and reorderProjects update database and invalidate cache", async () => {
			prisma.project.deleteMany.mockResolvedValueOnce({ count: 0 });
			await expect(deleteProject("missing", primaryOwner)).resolves.toBe(false);
			expect(deleteCacheKeyMock).not.toHaveBeenCalled();

			prisma.project.deleteMany.mockResolvedValueOnce({ count: 1 });
			await expect(deleteProject("proj-1", primaryOwner)).resolves.toBe(true);

			await expect(
				reorderProjects(["a", "a", "b"], primaryOwner),
			).resolves.toBe(true);
			expect(prisma.project.updateMany).toHaveBeenCalledWith({
				where: { id: "a" },
				data: { sortOrder: 0 },
			});
			expect(prisma.project.updateMany).toHaveBeenCalledWith({
				where: { id: "b" },
				data: { sortOrder: 1 },
			});
		});
	});

	describe("seedProjectsFromDefaults", () => {
		test("creates missing seeds with sort order and backfills missing dates only", async () => {
			prisma.project.findMany.mockResolvedValue([
				{
					id: "existing-tencent",
					owner: "juwenzhang",
					repo: "DAM",
					startDate: null,
				},
				{
					id: "existing-lhx-kit",
					owner: "juwenzhang",
					repo: "lhx-kit",
					startDate: "2026-05",
				},
			]);
			prisma.project.update.mockResolvedValue(projectRow());
			prisma.project.create.mockResolvedValue(projectRow());

			const created = await seedProjectsFromDefaults();
			expect(created).toBe(PROJECT_SEEDS.length - 2);
			expect(prisma.project.update).toHaveBeenCalledWith({
				where: { id: "existing-tencent" },
				data: { startDate: "2026-12", endDate: null },
			});
			expect(prisma.project.update).toHaveBeenCalledTimes(1);
			expect(prisma.project.create).toHaveBeenCalledWith({
				data: expect.objectContaining({
					owner: PROJECT_SEEDS[2].owner,
					repo: PROJECT_SEEDS[2].repo,
					sortOrder: 2,
				}),
			});
			expect(deleteCacheKeyMock).toHaveBeenCalled();
		});
	});
});
