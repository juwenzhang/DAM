import {
	type Actor,
	ActorForbiddenError,
	actorDisplayName,
	assertSignedInActor,
} from "#/modules/auth/contracts/actor";
import { getEditablePostForActor } from "#/modules/blog/application/publish.service.server";
import { loadCollabState } from "#/modules/collab/application/collab-document.service.server";
import {
	getCollabTokenSecret,
	getCollabWsUrl,
	signCollabToken,
} from "#/modules/collab/application/collab-token.server";
import {
	type CollabActiveSession,
	collabDocumentName,
} from "#/modules/collab/contracts/collab";
import { getPrisma } from "#/server/db/prisma.server";

export type CollabSessionResult =
	| CollabActiveSession
	| {
			enabled: false;
			reason: "collab_not_configured";
	  };

function isUniqueConstraintError(error: unknown): boolean {
	return (
		typeof error === "object" &&
		error !== null &&
		"code" in error &&
		(error as { code?: unknown }).code === "P2002"
	);
}

/**
 * 首次协作时把当前 Markdown 写成 Yjs 初始快照；并发打开时由数据库主键保证只写入一次，
 * 后到者读取已落库的快照再连接，避免多个客户端各自初始化产生重复正文。
 */
async function ensureCollabStateForPost(
	slug: string,
	postId: string,
	markdown: string,
	updatedByUserId: string,
): Promise<Uint8Array> {
	const existing = await loadCollabState(slug);
	if (existing) return existing;
	const { markdownToCollabState } = await import(
		"#/modules/collab/application/collab-seed.server"
	);
	const seeded = markdownToCollabState(markdown);
	try {
		await getPrisma().postCollabDocument.create({
			data: {
				postId,
				yjsState: Buffer.from(seeded),
				updatedByUserId,
			},
		});
		return seeded;
	} catch (error) {
		if (!isUniqueConstraintError(error)) throw error;
		const raced = await loadCollabState(slug);
		return raced ?? seeded;
	}
}

/** 为可编辑该文章的用户签发短时 WebSocket 握手令牌；未配置 Railway 协作服务时降级禁用 */
export async function createCollabSessionForActor(
	slug: string,
	actor: Actor,
): Promise<CollabSessionResult> {
	assertSignedInActor(actor, "请先登录");
	const post = await getEditablePostForActor(slug, actor);
	if (!post) throw new ActorForbiddenError("无权协作编辑这篇文章");
	if (!actor.userId) throw new ActorForbiddenError("当前用户未关联站点账号");
	const url = getCollabWsUrl();
	const secret = getCollabTokenSecret();
	if (!url || !secret) {
		return { enabled: false, reason: "collab_not_configured" };
	}
	const postRow = await getPrisma().post.findUnique({
		where: { slug },
		select: { id: true },
	});
	if (!postRow) throw new Error("文章不存在");
	const state = await ensureCollabStateForPost(
		slug,
		postRow.id,
		post.content ?? "",
		actor.userId,
	);
	const token = signCollabToken(
		{
			slug,
			userId: actor.userId,
			login: actor.login || actor.name || actor.userId,
			isOwner: actor.isOwner,
		},
		{ secret },
	);
	return {
		enabled: true,
		url,
		token,
		documentName: collabDocumentName(slug),
		stateBase64: Buffer.from(state).toString("base64"),
		user: {
			id: actor.userId,
			name: actorDisplayName(actor) || actor.name || actor.userId,
		},
	};
}
