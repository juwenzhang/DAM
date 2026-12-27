import { beforeEach, describe, expect, rstest, test } from "@rstest/core";

rstest.mock("#/modules/blog/application/publish.service.server", () => ({
	getEditablePostForActor: rstest.fn(),
}));

rstest.mock("#/modules/collab/application/collab-token.server", () => ({
	getCollabTokenSecret: rstest.fn(),
	getCollabWsUrl: rstest.fn(),
	signCollabToken: rstest.fn(),
	verifyCollabToken: rstest.fn(),
}));

rstest.mock("#/modules/collab/application/collab-seed.server", () => ({
	markdownToCollabState: rstest.fn(),
}));

rstest.mock("#/server/db/prisma.server", () => ({
	getPrisma: rstest.fn(),
}));

import { SiteRole } from "#/generated/prisma/client";
import { ActorForbiddenError } from "#/modules/auth/contracts/actor";
import { getEditablePostForActor } from "#/modules/blog/application/publish.service.server";
import { createCollabSessionForActor } from "#/modules/collab/application/collab.service.server";
import {
	authorizeCollabDocument,
	loadCollabState,
	saveCollabState,
} from "#/modules/collab/application/collab-document.service.server";
import { markdownToCollabState } from "#/modules/collab/application/collab-seed.server";
import {
	getCollabTokenSecret,
	getCollabWsUrl,
	signCollabToken,
	verifyCollabToken,
} from "#/modules/collab/application/collab-token.server";
import { getPrisma } from "#/server/db/prisma.server";
import {
	emptyActor,
	ownerActor,
	standardViewer,
} from "../helpers/api-v1-route";

const getEditablePostForActorMock = rstest.mocked(getEditablePostForActor);
const getCollabTokenSecretMock = rstest.mocked(getCollabTokenSecret);
const getCollabWsUrlMock = rstest.mocked(getCollabWsUrl);
const signCollabTokenMock = rstest.mocked(signCollabToken);
const verifyCollabTokenMock = rstest.mocked(verifyCollabToken);
const markdownToCollabStateMock = rstest.mocked(markdownToCollabState);
const getPrismaMock = rstest.mocked(getPrisma);

interface PrismaMock {
	post: { findUnique: ReturnType<typeof rstest.fn> };
	postCollabDocument: {
		create: ReturnType<typeof rstest.fn>;
		upsert: ReturnType<typeof rstest.fn>;
	};
	user: { findUnique: ReturnType<typeof rstest.fn> };
}

function createPrismaMock(): PrismaMock {
	return {
		post: { findUnique: rstest.fn() },
		postCollabDocument: {
			create: rstest.fn(),
			upsert: rstest.fn(),
		},
		user: { findUnique: rstest.fn() },
	};
}

const editablePost = {
	slug: "hello-world",
	title: "Hello World",
	description: "desc",
	date: "2026-01-01",
	tags: [],
	status: "draft",
	visibility: "private",
	content: "# Hello\n\nBody",
};

describe("createCollabSessionForActor", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		getEditablePostForActorMock.mockResolvedValue(editablePost as never);
		getCollabWsUrlMock.mockReturnValue("https://collab.example.com");
		getCollabTokenSecretMock.mockReturnValue("collab-secret");
		signCollabTokenMock.mockReturnValue("signed-token");
		verifyCollabTokenMock.mockReturnValue(null);
		markdownToCollabStateMock.mockReturnValue(new Uint8Array([1, 2, 3]));
		prisma.post.findUnique.mockResolvedValue({ id: "post-1" });
		prisma.postCollabDocument.create.mockResolvedValue({});
		prisma.postCollabDocument.upsert.mockResolvedValue({});
	});

	test("rejects anonymous, unauthorized and userless actors", async () => {
		await expect(
			createCollabSessionForActor("hello-world", emptyActor()),
		).rejects.toBeInstanceOf(ActorForbiddenError);

		getEditablePostForActorMock.mockResolvedValueOnce(null);
		await expect(
			createCollabSessionForActor("hello-world", standardViewer),
		).rejects.toBeInstanceOf(ActorForbiddenError);

		await expect(
			createCollabSessionForActor("hello-world", {
				...standardViewer,
				userId: undefined,
				identityId: "gh-1",
			}),
		).rejects.toThrow("当前用户未关联站点账号");
	});

	test("returns disabled when collab service is not configured", async () => {
		getCollabWsUrlMock.mockReturnValueOnce(null);
		await expect(
			createCollabSessionForActor("hello-world", standardViewer),
		).resolves.toEqual({ enabled: false, reason: "collab_not_configured" });

		getCollabWsUrlMock.mockReturnValue("https://collab.example.com");
		getCollabTokenSecretMock.mockReturnValueOnce(null);
		await expect(
			createCollabSessionForActor("hello-world", standardViewer),
		).resolves.toEqual({ enabled: false, reason: "collab_not_configured" });
		expect(prisma.post.findUnique).not.toHaveBeenCalled();
	});

	test("throws when post row is missing after editable check", async () => {
		prisma.post.findUnique.mockResolvedValueOnce(null);
		await expect(
			createCollabSessionForActor("hello-world", standardViewer),
		).rejects.toThrow("文章不存在");
	});

	test("reuses existing Yjs state and signs session token", async () => {
		prisma.post.findUnique
			.mockResolvedValueOnce({ id: "post-1" })
			.mockResolvedValueOnce({
				collabDocument: { yjsState: Buffer.from([9, 8, 7]) },
			});

		const result = await createCollabSessionForActor(
			"hello-world",
			standardViewer,
		);

		expect(result).toMatchObject({
			enabled: true,
			url: "https://collab.example.com",
			token: "signed-token",
			documentName: "post:hello-world",
			stateBase64: Buffer.from([9, 8, 7]).toString("base64"),
			user: { id: "user-1", name: "alice" },
		});
		expect(markdownToCollabStateMock).not.toHaveBeenCalled();
		expect(signCollabTokenMock).toHaveBeenCalledWith(
			{
				slug: "hello-world",
				userId: "user-1",
				login: "alice",
				isOwner: false,
			},
			{ secret: "collab-secret" },
		);
	});

	test("seeds initial Yjs state and recovers from concurrent primary key conflict", async () => {
		prisma.post.findUnique.mockReset();
		prisma.post.findUnique
			.mockResolvedValueOnce({ id: "post-1" })
			.mockResolvedValueOnce(null)
			.mockResolvedValueOnce({
				collabDocument: { yjsState: Buffer.from([4, 5]) },
			});
		prisma.postCollabDocument.create.mockRejectedValueOnce({ code: "P2002" });

		const result = await createCollabSessionForActor("hello-world", ownerActor);

		expect(markdownToCollabStateMock).toHaveBeenCalledWith(
			editablePost.content,
		);
		expect(prisma.postCollabDocument.create).toHaveBeenCalledWith({
			data: {
				postId: "post-1",
				yjsState: Buffer.from([1, 2, 3]),
				updatedByUserId: "owner-1",
			},
		});
		expect(result).toMatchObject({
			enabled: true,
			stateBase64: Buffer.from([4, 5]).toString("base64"),
			user: { id: "owner-1", name: "luhanxin" },
		});
	});

	test("rethrows non-conflict errors while seeding state", async () => {
		prisma.post.findUnique
			.mockResolvedValueOnce({ id: "post-1" })
			.mockResolvedValueOnce(null);
		prisma.postCollabDocument.create.mockRejectedValueOnce(
			new Error("db down"),
		);
		await expect(
			createCollabSessionForActor("hello-world", standardViewer),
		).rejects.toThrow("db down");
	});
});

describe("collab document service", () => {
	let prisma: PrismaMock;

	beforeEach(() => {
		prisma = createPrismaMock();
		getPrismaMock.mockReturnValue(prisma as never);
		prisma.user.findUnique.mockResolvedValue({
			id: "user-1",
			role: SiteRole.USER,
		});
		prisma.post.findUnique.mockResolvedValue({
			id: "post-1",
			authorUserId: "user-1",
			collaborators: [],
		});
		prisma.postCollabDocument.upsert.mockResolvedValue({});
	});

	test("authorizeCollabDocument validates token and document name", async () => {
		verifyCollabTokenMock.mockReturnValueOnce(null);
		await expect(
			authorizeCollabDocument("bad", "post:hello-world"),
		).rejects.toThrow("invalid collab token");

		verifyCollabTokenMock.mockReturnValueOnce(payload());
		await expect(
			authorizeCollabDocument("token", "post:Bad_Slug"),
		).rejects.toThrow("document mismatch");

		verifyCollabTokenMock.mockReturnValueOnce(payload({ slug: "other-post" }));
		await expect(
			authorizeCollabDocument("token", "post:hello-world"),
		).rejects.toThrow("document mismatch");
	});

	test("authorizeCollabDocument checks existence and edit permissions", async () => {
		verifyCollabTokenMock.mockReturnValue(payload());
		prisma.post.findUnique.mockResolvedValueOnce(null);
		await expect(
			authorizeCollabDocument("token", "post:hello-world"),
		).rejects.toThrow("post or user not found");

		prisma.user.findUnique.mockResolvedValueOnce(null);
		await expect(
			authorizeCollabDocument("token", "post:hello-world"),
		).rejects.toThrow("post or user not found");

		prisma.post.findUnique.mockResolvedValueOnce({
			id: "post-1",
			authorUserId: "someone-else",
			collaborators: [],
		});
		await expect(
			authorizeCollabDocument("token", "post:hello-world"),
		).rejects.toThrow("forbidden");

		prisma.post.findUnique.mockResolvedValueOnce({
			id: "post-1",
			authorUserId: "someone-else",
			collaborators: [{ userId: "user-1" }],
		});
		await expect(
			authorizeCollabDocument("token", "post:hello-world"),
		).resolves.toMatchObject({
			slug: "hello-world",
			userId: "user-1",
			isOwner: false,
			login: "alice",
		});
	});

	test("authorizeCollabDocument honors token owner flag and site owner role", async () => {
		verifyCollabTokenMock.mockReturnValue(
			payload({ isOwner: true, login: "" }),
		);
		prisma.post.findUnique.mockResolvedValueOnce({
			id: "post-1",
			authorUserId: "someone-else",
			collaborators: [],
		});
		await expect(
			authorizeCollabDocument("token", "post:hello-world"),
		).resolves.toMatchObject({
			isOwner: true,
			login: "user-1",
		});

		verifyCollabTokenMock.mockReturnValue(payload());
		prisma.user.findUnique.mockResolvedValueOnce({
			id: "user-1",
			role: SiteRole.OWNER,
		});
		prisma.post.findUnique.mockResolvedValueOnce({
			id: "post-1",
			authorUserId: "someone-else",
			collaborators: [],
		});
		await expect(
			authorizeCollabDocument("token", "post:hello-world"),
		).resolves.toMatchObject({ isOwner: true });
	});

	test("loadCollabState returns null or bytes and saveCollabState persists", async () => {
		prisma.post.findUnique.mockResolvedValueOnce(null);
		await expect(loadCollabState("missing")).resolves.toBeNull();

		prisma.post.findUnique.mockResolvedValueOnce({
			collabDocument: { yjsState: Buffer.from([1, 2]) },
		});
		const state = await loadCollabState("hello-world");
		expect(Array.from(state ?? [])).toEqual([1, 2]);

		prisma.post.findUnique.mockResolvedValueOnce(null);
		await saveCollabState("missing", new Uint8Array([1]));
		expect(prisma.postCollabDocument.upsert).not.toHaveBeenCalled();

		prisma.post.findUnique.mockResolvedValueOnce({ id: "post-1" });
		await saveCollabState("hello-world", new Uint8Array([1, 2, 3]), "user-1");
		expect(prisma.postCollabDocument.upsert).toHaveBeenCalledWith({
			where: { postId: "post-1" },
			create: {
				postId: "post-1",
				yjsState: Buffer.from([1, 2, 3]),
				updatedByUserId: "user-1",
			},
			update: {
				yjsState: Buffer.from([1, 2, 3]),
				updatedByUserId: "user-1",
			},
		});

		prisma.post.findUnique.mockResolvedValueOnce({ id: "post-1" });
		await saveCollabState("hello-world", new Uint8Array([4]));
		expect(prisma.postCollabDocument.upsert).toHaveBeenLastCalledWith(
			expect.objectContaining({
				create: expect.objectContaining({ updatedByUserId: null }),
			}),
		);
	});
});

function payload(overrides: Record<string, unknown> = {}) {
	return {
		slug: "hello-world",
		userId: "user-1",
		login: "alice",
		isOwner: false,
		exp: 9_999_999_999,
		...overrides,
	};
}
